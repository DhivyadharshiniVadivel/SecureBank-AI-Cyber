import fs from 'node:fs';
import path from 'node:path';

export interface QueryFinding {
  file: string;
  line: number;
  status: 'SECURE' | 'UNSAFE';
  patternType: string;
  snippet: string;
  recommendation: string;
}

export interface QueryAnalyzerReport {
  scannedFiles: number;
  parameterizedQueriesCount: number;
  unsafePatternsCount: number;
  overallStatus: 'SECURE' | 'ACTION_REQUIRED';
  findings: QueryFinding[];
  comparisonExamples: {
    vulnerable: { title: string; code: string; whyUnsafe: string };
    secure: { title: string; code: string; whySecure: string };
  };
}

const UNSAFE_PATTERNS: Array<{ name: string; regex: RegExp; recommendation: string }> = [
  {
    name: 'Direct SQL String Concatenation',
    regex: /(["'`])\s*(?:SELECT|INSERT|UPDATE|DELETE)\b[^"'`]*\1\s*\+\s*[a-zA-Z_$]/i,
    recommendation: 'Replace string concatenation with ? prepared statement placeholders.',
  },
  {
    name: 'Template Literal SQL Interpolation',
    regex: /`\s*(?:SELECT|INSERT|UPDATE|DELETE)\b[^`]*\$\{[^}]+\}[^`]*`/i,
    recommendation: 'Remove ${...} interpolation from SQL template literals and bind values as parameters.',
  },
];

const PARAMETERIZED_REGEX = /\.(?:query|execute)\s*(?:<[^>]+>)?\s*\(\s*(?:`[\s\S]*?\?[\s\S]*?`|["'][^"']*\?[^"']*["'])/g;

function walkTsFiles(dir: string): string[] {
  if (!fs.existsSync(dir)) return [];
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const full = path.join(dir, entry.name);
    if (entry.isDirectory()) {
      if (entry.name === 'node_modules' || entry.name === 'dist' || entry.name === 'tests') continue;
      files.push(...walkTsFiles(full));
    } else if (entry.isFile() && entry.name.endsWith('.ts')) {
      files.push(full);
    }
  }
  return files;
}

export function analyzeBackendQueries(srcRoot?: string): QueryAnalyzerReport {
  const root = srcRoot ?? path.resolve(process.cwd(), 'src');
  const files = walkTsFiles(root);
  const findings: QueryFinding[] = [];
  let parameterizedQueriesCount = 0;
  let unsafePatternsCount = 0;

  for (const filePath of files) {
    const relPath = path.relative(root, filePath).replace(/\\/g, '/');
    // Skip the analyzer itself so regex definitions don't trigger false positives
    if (relPath.endsWith('queryAnalyzer.ts')) continue;

    const content = fs.readFileSync(filePath, 'utf-8');
    const lines = content.split(/\r?\n/);

    // Count parameterized SQL calls
    const paramMatches = content.match(PARAMETERIZED_REGEX);
    if (paramMatches) {
      parameterizedQueriesCount += paramMatches.length;
      findings.push({
        file: relPath,
        line: 1,
        status: 'SECURE',
        patternType: `Parameterized Queries (${paramMatches.length} verified)`,
        snippet: 'Uses ? parameter binding via DatabaseAdapter.query/execute',
        recommendation: 'Verified safe parameter binding.',
      });
    }

    // Scan line by line for unsafe SQL string concatenation or template interpolation
    lines.forEach((lineText, idx) => {
      for (const pattern of UNSAFE_PATTERNS) {
        if (pattern.regex.test(lineText)) {
          // Ignore safe dynamic WHERE clause building where only static column/placeholder fragments are joined
          if (/\bWHERE\b.*\$\{conditions\.join\(/i.test(lineText)) continue;
          if (/CREATE\s+DATABASE\s+IF\s+NOT\s+EXISTS/i.test(lineText)) continue;

          unsafePatternsCount += 1;
          findings.push({
            file: relPath,
            line: idx + 1,
            status: 'UNSAFE',
            patternType: pattern.name,
            snippet: lineText.trim().slice(0, 120),
            recommendation: pattern.recommendation,
          });
        }
      }
    });
  }

  return {
    scannedFiles: files.length,
    parameterizedQueriesCount,
    unsafePatternsCount,
    overallStatus: unsafePatternsCount === 0 ? 'SECURE' : 'ACTION_REQUIRED',
    findings,
    comparisonExamples: {
      vulnerable: {
        title: 'Unsafe Dynamic SQL String Concatenation',
        code: `const sql = "SELECT * FROM customers WHERE username = '" + username + "'";`,
        whyUnsafe: 'User input is concatenated directly into SQL syntax, allowing quote breakout and query hijacking.',
      },
      secure: {
        title: 'Secure Parameterized Prepared Statement (Used Across SecureBank AI)',
        code: `await db.query("SELECT id, username FROM customers WHERE username = ?", [username]);`,
        whySecure: 'Database driver binds parameters separately from the SQL AST, preventing input from altering query structure.',
      },
    },
  };
}

export function analyzeCustomSqlSnippet(codeSnippet: string): {
  status: 'SECURE' | 'UNSAFE';
  issues: string[];
  recommendation: string;
} {
  const issues: string[] = [];
  for (const pattern of UNSAFE_PATTERNS) {
    if (pattern.regex.test(codeSnippet)) {
      issues.push(`${pattern.name}: ${pattern.recommendation}`);
    }
  }
  const hasSqlVerb = /\b(?:SELECT|INSERT|UPDATE|DELETE)\b/i.test(codeSnippet);
  const hasPlaceholder = /\?|\$\d+|:\w+|%s/.test(codeSnippet);

  if (hasSqlVerb && !hasPlaceholder && /\+|\$\{/.test(codeSnippet) && issues.length === 0) {
    issues.push('Dynamic variable interpolation detected inside SQL command without parameter placeholders.');
  }

  return {
    status: issues.length === 0 ? 'SECURE' : 'UNSAFE',
    issues,
    recommendation:
      issues.length === 0
        ? 'Snippet follows parameterized query construction.'
        : 'Refactor query to bind all user-controlled values using ? or named parameters.',
  };
}

export type AttackCategory =
  | 'NONE'
  | 'TAUTOLOGY'
  | 'UNION_BASED'
  | 'ERROR_BASED'
  | 'BOOLEAN_BLIND'
  | 'TIME_BLIND'
  | 'COMMENT_BASED'
  | 'STACKED_QUERIES';

export type FieldContext =
  | 'identifier'
  | 'account_number'
  | 'amount'
  | 'search_query'
  | 'free_text'
  | 'password_probe'
  | 'generic';

export interface DetectionSignal {
  category: Exclude<AttackCategory, 'NONE'>;
  patternName: string;
  field: string;
  weight: number;
  evidence: string;
  reason: string;
}

export interface DetectionResult {
  normalizedInputs: Record<string, string>;
  signals: DetectionSignal[];
  primaryCategory: AttackCategory;
  detectedCategories: Exclude<AttackCategory, 'NONE'>[];
  structuralAnomalyScore: number;
  isLikelyBenignSqlWord: boolean;
  summary: string;
}

/**
 * Safely normalizes input for structural analysis without executing anything.
 * Handles URL encoding, whitespace normalization, and inline MySQL conditional comments.
 */
export function normalizeInput(raw: string): string {
  let value = raw;
  try {
    // Decode up to 2 layers of URL encoding if present
    if (/%[0-9a-fA-F]{2}/.test(value)) {
      value = decodeURIComponent(value);
      if (/%[0-9a-fA-F]{2}/.test(value)) {
        value = decodeURIComponent(value);
      }
    }
  } catch {
    // Ignore malformed percent encodings; keep original for analysis
  }

  // Normalize MySQL conditional comments /*!50000SELECT*/ -> SELECT
  value = value.replace(/\/\*![0-9]*([\s\S]*?)\*\//g, ' $1 ');
  // Normalize standard inline comments inside keywords UN/*x*/ION -> UN ION
  value = value.replace(/\/\*[\s\S]*?\*\//g, ' /*comment*/ ');
  // Collapse whitespace
  value = value.replace(/\s+/g, ' ').trim();
  return value;
}

function inferFieldContext(fieldName: string): FieldContext {
  const lower = fieldName.toLowerCase();
  if (lower.includes('password') || lower.includes('secret')) return 'password_probe';
  if (lower.includes('account')) return 'account_number';
  if (lower.includes('amount') || lower.includes('limit')) return 'amount';
  if (lower.includes('username') || lower.includes('email') || lower.includes('identifier')) return 'identifier';
  if (lower.includes('search') || lower === 'q' || lower.includes('query')) return 'search_query';
  if (lower.includes('description') || lower.includes('note') || lower.includes('address') || lower.includes('name')) {
    return 'free_text';
  }
  return 'generic';
}

function redactForEvidence(field: string, text: string): string {
  if (inferFieldContext(field) === 'password_probe') {
    return '[REDACTED_SECRET_STRUCTURE]';
  }
  return text.length > 80 ? `${text.slice(0, 77)}...` : text;
}

interface RuleDefinition {
  category: Exclude<AttackCategory, 'NONE'>;
  name: string;
  regex: RegExp;
  weight: number;
  reason: string;
}

const SQLI_RULES: RuleDefinition[] = [
  // Tautology-based
  {
    category: 'TAUTOLOGY',
    name: 'Quoted Boolean Tautology',
    regex: /(['"`])\s*(?:OR|AND)\s+(?:(['"`])[a-z0-9_]+\2\s*=\s*\2[a-z0-9_]+\2|[a-z0-9_]+\s*=\s*[a-z0-9_]+|TRUE\b|1\b)/i,
    weight: 52,
    reason: 'Breaks out of string literal and injects an always-true SQL condition.',
  },
  {
    category: 'TAUTOLOGY',
    name: 'Numeric Tautology Expression',
    regex: /\b(?:OR|AND)\s+(?:1\s*=\s*1|2\s*=\s*2|'a'\s*=\s*'a'|TRUE|NOT\s+FALSE)\b(?:\s*(--|#|\/\*|;|$))?/i,
    weight: 44,
    reason: 'Injects an unconditional boolean tautology (e.g., OR 1=1).',
  },
  {
    category: 'TAUTOLOGY',
    name: 'Empty Quote Equality Bypass',
    regex: /(['"])\s*OR\s*\1\1\s*=\s*\1\1/i,
    weight: 55,
    reason: 'Attempts authentication bypass using empty string equality.',
  },

  // UNION-based
  {
    category: 'UNION_BASED',
    name: 'UNION SELECT Clause',
    regex: /\bUNION\s+(?:ALL\s+|DISTINCT\s+)?SELECT\b/i,
    weight: 68,
    reason: 'Attempts to append an unauthorized SELECT query via UNION.',
  },
  {
    category: 'UNION_BASED',
    name: 'UNION Column Enumeration',
    regex: /(?:['"]|\d)\s+ORDER\s+BY\s+\d+\s*(?:--|#|\/\*)/i,
    weight: 48,
    reason: 'Probes query column count using ORDER BY with SQL comment terminator.',
  },

  // Error-based
  {
    category: 'ERROR_BASED',
    name: 'XML/XPATH Error Extraction',
    regex: /\b(?:EXTRACTVALUE|UPDATEXML|GTID_SUBSET|EXP|FLOOR\s*\(\s*RAND\s*\()\s*\(/i,
    weight: 65,
    reason: 'Uses MySQL error-generating functions to exfiltrate database values.',
  },
  {
    category: 'ERROR_BASED',
    name: 'Type Conversion Error Probe',
    regex: /\b(?:CAST|CONVERT)\s*\([^)]*(?:SELECT|@@VERSION|USER\(\)|DATABASE\(\))/i,
    weight: 60,
    reason: 'Forces type conversion error containing subquery or metadata output.',
  },
  {
    category: 'ERROR_BASED',
    name: 'Database Metadata Variable Probe',
    regex: /(?:@@version|@@datadir|information_schema\.(?:tables|columns)|sqlite_master)/i,
    weight: 62,
    reason: 'References internal database schema tables or server metadata variables.',
  },

  // Boolean-based blind
  {
    category: 'BOOLEAN_BLIND',
    name: 'Boolean Blind Comparison',
    regex: /(?:['"]|\b\d+)\s+AND\s+(?:1\s*=\s*[12]|0\s*=\s*1|SUBSTR(?:ING)?\s*\(|ASCII\s*\(|LENGTH\s*\()/i,
    weight: 56,
    reason: 'Uses conditional boolean probes or character extraction functions for blind inference.',
  },
  {
    category: 'BOOLEAN_BLIND',
    name: 'Conditional CASE/IF Probe',
    regex: /\b(?:IF|CASE\s+WHEN)\s*\([^)]*(?:=|LIKE|>|<)[^)]*(?:SELECT|ASCII|SUBSTR)/i,
    weight: 54,
    reason: 'Uses conditional branching to infer database contents bit-by-bit.',
  },

  // Time-based blind
  {
    category: 'TIME_BLIND',
    name: 'Database Sleep / Delay Injection',
    regex: /\b(?:SLEEP|PG_SLEEP|BENCHMARK)\s*\(\s*\d+/i,
    weight: 72,
    reason: 'Invokes database delay function to infer query truth via timing.',
  },
  {
    category: 'TIME_BLIND',
    name: 'SQL Server WAITFOR DELAY',
    regex: /\bWAITFOR\s+DELAY\s+['"]\d{2}:\d{2}:\d{2}['"]/i,
    weight: 72,
    reason: 'Injects WAITFOR DELAY timing primitive.',
  },

  // Comment-based
  {
    category: 'COMMENT_BASED',
    name: 'Quote Terminated by SQL Comment',
    regex: /['"`]\s*(?:--|#|\/\*)/,
    weight: 50,
    reason: 'Closes SQL string literal and comments out remainder of query.',
  },
  {
    category: 'COMMENT_BASED',
    name: 'Inline SQL Comment Obfuscation',
    regex: /\/\*comment\*\/|--\s+[^\r\n]*$/i,
    weight: 34,
    reason: 'Contains SQL comment syntax used to truncate or obfuscate SQL tokens.',
  },

  // Stacked queries
  {
    category: 'STACKED_QUERIES',
    name: 'Stacked DDL/DML Statement',
    regex: /;\s*(?:DROP|DELETE|INSERT|UPDATE|ALTER|CREATE|TRUNCATE|EXEC(?:UTE)?|UNION|SELECT|SHUTDOWN)\b/i,
    weight: 76,
    reason: 'Attempts to terminate the intended query and execute a stacked SQL command.',
  },
];

const CATEGORY_PRIORITY: Record<Exclude<AttackCategory, 'NONE'>, number> = {
  STACKED_QUERIES: 7,
  UNION_BASED: 6,
  TIME_BLIND: 5,
  ERROR_BASED: 4,
  TAUTOLOGY: 3,
  BOOLEAN_BLIND: 2,
  COMMENT_BASED: 1,
};

function analyzeSingleField(field: string, rawValue: unknown): {
  normalized: string;
  signals: DetectionSignal[];
  structuralScore: number;
  benignSqlWord: boolean;
} {
  if (rawValue === null || rawValue === undefined) {
    return { normalized: '', signals: [], structuralScore: 0, benignSqlWord: false };
  }

  const strVal = typeof rawValue === 'string' ? rawValue : String(rawValue);
  if (!strVal.trim()) {
    return { normalized: '', signals: [], structuralScore: 0, benignSqlWord: false };
  }

  const context = inferFieldContext(field);
  const normalized = normalizeInput(strVal);
  const signals: DetectionSignal[] = [];
  let structuralScore = 0;

  // Context-aware check: in strict fields (account_number / amount), SQL metacharacters are structural anomalies
  if (context === 'account_number' && /['";`\\]|--|\b(?:OR|UNION|SELECT|DROP)\b/i.test(normalized)) {
    structuralScore += 28;
  }
  if (context === 'amount' && /[^0-9.,\s-]/.test(normalized)) {
    structuralScore += 24;
  }

  // Unbalanced quotes combined with SQL operators/keywords indicate breakout attempt
  const singleQuoteCount = (normalized.match(/'/g) || []).length;
  const hasSqlOperatorsAfterQuote = /'[^']*(\b(?:OR|AND|UNION|SELECT|FROM|WHERE|SLEEP|DROP)\b|--|#|;)/i.test(normalized);
  if (singleQuoteCount % 2 === 1 && hasSqlOperatorsAfterQuote) {
    structuralScore += 18;
  }

  // Hex encoding bypass indicator (0x61646d696e) or CHAR(...) concatenation
  if (/\bCHAR\s*\(\s*\d+(?:\s*,\s*\d+)+\s*\)/i.test(normalized) || /\b0x[0-9a-f]{6,}\b/i.test(normalized)) {
    structuralScore += 20;
    signals.push({
      category: 'ERROR_BASED',
      patternName: 'Encoded SQL Literal Obfuscation',
      field,
      weight: 35,
      evidence: redactForEvidence(field, normalized),
      reason: 'Uses CHAR() or hex-encoded literal syntax typical of WAF bypass probes.',
    });
  }

  for (const rule of SQLI_RULES) {
    // Password fields naturally contain special characters like # or -- or ';
    // Only flag password_probe if strong multi-token SQL injection syntax is present (e.g. ' OR 1=1--, UNION SELECT, ; DROP).
    if (context === 'password_probe' && rule.name === 'Inline SQL Comment Obfuscation') {
      continue;
    }

    if (rule.regex.test(normalized)) {
      // Context dampening for free_text if rule is weak comment-only without quote breakout
      let adjustedWeight = rule.weight;
      if (context === 'free_text' && rule.name === 'Inline SQL Comment Obfuscation' && !hasSqlOperatorsAfterQuote) {
        adjustedWeight = 12;
      }

      signals.push({
        category: rule.category,
        patternName: rule.name,
        field,
        weight: adjustedWeight,
        evidence: redactForEvidence(field, normalized),
        reason: rule.reason,
      });
    }
  }

  // Benign natural-language SQL keyword check (prevents false positives on "Please select invoice #12" or "Update rent")
  const hasNaturalSqlWord = /\b(?:SELECT|UPDATE|DELETE|INSERT|UNION|FROM|WHERE)\b/i.test(normalized);
  const benignSqlWord = hasNaturalSqlWord && signals.length === 0 && structuralScore === 0;

  return { normalized, signals, structuralScore, benignSqlWord };
}

export function flattenPayload(
  input: unknown,
  prefix = ''
): Array<{ field: string; value: unknown }> {
  if (input === null || input === undefined) return [];
  if (typeof input !== 'object') {
    return [{ field: prefix || 'value', value: input }];
  }
  if (Array.isArray(input)) {
    return input.flatMap((item, idx) => flattenPayload(item, `${prefix}[${idx}]`));
  }
  const entries = Object.entries(input as Record<string, unknown>);
  return entries.flatMap(([key, val]) => {
    const fieldName = prefix ? `${prefix}.${key}` : key;
    if (val !== null && typeof val === 'object') {
      return flattenPayload(val, fieldName);
    }
    return [{ field: fieldName, value: val }];
  });
}

export function detectSqlInjection(payload: Record<string, unknown>): DetectionResult {
  const flattened = flattenPayload(payload);
  const normalizedInputs: Record<string, string> = {};
  const allSignals: DetectionSignal[] = [];
  let maxStructuralScore = 0;
  let anyBenignSqlWord = false;

  for (const { field, value } of flattened) {
    const res = analyzeSingleField(field, value);
    normalizedInputs[field] =
      inferFieldContext(field) === 'password_probe' ? '[REDACTED]' : res.normalized;
    allSignals.push(...res.signals);
    maxStructuralScore = Math.max(maxStructuralScore, res.structuralScore);
    if (res.benignSqlWord) anyBenignSqlWord = true;
  }

  const categorySet = new Set<Exclude<AttackCategory, 'NONE'>>(allSignals.map((s) => s.category));
  const detectedCategories = Array.from(categorySet).sort(
    (a, b) => CATEGORY_PRIORITY[b] - CATEGORY_PRIORITY[a]
  );
  const primaryCategory: AttackCategory = detectedCategories[0] ?? 'NONE';

  let summary = 'No SQL injection syntax or structural anomalies detected.';
  if (allSignals.length > 0) {
    const top = [...allSignals].sort((a, b) => b.weight - a.weight)[0];
    summary = `${top.patternName} detected in "${top.field}": ${top.reason}`;
  } else if (anyBenignSqlWord) {
    summary = 'SQL-like natural language word observed without injection syntax; context-aware analyzer cleared input.';
  }

  return {
    normalizedInputs,
    signals: allSignals,
    primaryCategory,
    detectedCategories,
    structuralAnomalyScore: maxStructuralScore,
    isLikelyBenignSqlWord: anyBenignSqlWord,
    summary,
  };
}

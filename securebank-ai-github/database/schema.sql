-- SecureBank AI - MySQL 8.0+ Database Schema
-- Intelligent Banking Application with Real-Time SQL Injection Detection, Analysis & Prevention

CREATE DATABASE IF NOT EXISTS securebank_ai
  CHARACTER SET utf8mb4
  COLLATE utf8mb4_unicode_ci;

USE securebank_ai;

-- 1. Customers
CREATE TABLE IF NOT EXISTS customers (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_uid VARCHAR(36) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  mobile_number VARCHAR(24) NOT NULL,
  username VARCHAR(60) NOT NULL UNIQUE,
  password_hash VARCHAR(255) NOT NULL,
  address VARCHAR(255) DEFAULT '',
  status ENUM('ACTIVE', 'SUSPENDED', 'LOCKED') NOT NULL DEFAULT 'ACTIVE',
  failed_login_attempts INT NOT NULL DEFAULT 0,
  locked_until DATETIME NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  INDEX idx_customers_email (email),
  INDEX idx_customers_username (username)
) ENGINE=InnoDB;

-- 2. Bank Accounts
CREATE TABLE IF NOT EXISTS bank_accounts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  account_number VARCHAR(20) NOT NULL UNIQUE,
  account_type ENUM('SAVINGS', 'CHECKING', 'PREMIUM_SAVINGS') NOT NULL DEFAULT 'SAVINGS',
  balance DECIMAL(15, 2) NOT NULL DEFAULT 0.00,
  currency VARCHAR(8) NOT NULL DEFAULT 'INR',
  daily_transfer_limit DECIMAL(15, 2) NOT NULL DEFAULT 250000.00,
  status ENUM('ACTIVE', 'FROZEN', 'CLOSED') NOT NULL DEFAULT 'ACTIVE',
  is_demo_account BOOLEAN NOT NULL DEFAULT TRUE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_bank_accounts_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  INDEX idx_bank_accounts_customer (customer_id),
  INDEX idx_bank_accounts_number (account_number)
) ENGINE=InnoDB;

-- 3. Transactions
CREATE TABLE IF NOT EXISTS transactions (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  transaction_ref VARCHAR(40) NOT NULL UNIQUE,
  account_id BIGINT UNSIGNED NOT NULL,
  counterparty_account_number VARCHAR(20) NOT NULL,
  counterparty_name VARCHAR(120) NOT NULL,
  direction ENUM('DEBIT', 'CREDIT') NOT NULL,
  transaction_type ENUM('TRANSFER', 'OPENING_DEPOSIT', 'SELF_DEPOSIT', 'BILL_PAYMENT', 'FD_BOOKING', 'FD_REDEMPTION', 'REVERSAL') NOT NULL DEFAULT 'TRANSFER',
  amount DECIMAL(15, 2) NOT NULL,
  balance_after DECIMAL(15, 2) NOT NULL,
  description VARCHAR(255) NOT NULL,
  status ENUM('COMPLETED', 'FAILED', 'ROLLED_BACK', 'BLOCKED') NOT NULL DEFAULT 'COMPLETED',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_transactions_account FOREIGN KEY (account_id) REFERENCES bank_accounts(id) ON DELETE CASCADE,
  INDEX idx_transactions_account_created (account_id, created_at DESC),
  INDEX idx_transactions_ref (transaction_ref)
) ENGINE=InnoDB;

-- 4. Beneficiaries
CREATE TABLE IF NOT EXISTS beneficiaries (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  beneficiary_name VARCHAR(120) NOT NULL,
  account_number VARCHAR(20) NOT NULL,
  nickname VARCHAR(80) DEFAULT '',
  bank_name VARCHAR(120) NOT NULL DEFAULT 'SecureBank AI',
  is_verified BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  CONSTRAINT fk_beneficiaries_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  UNIQUE KEY uq_customer_beneficiary_acct (customer_id, account_number),
  INDEX idx_beneficiaries_customer (customer_id)
) ENGINE=InnoDB;

-- 5. Login History
CREATE TABLE IF NOT EXISTS login_history (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NULL,
  attempted_identifier VARCHAR(160) NOT NULL,
  role ENUM('CUSTOMER', 'ADMIN') NOT NULL DEFAULT 'CUSTOMER',
  ip_address VARCHAR(64) NOT NULL DEFAULT '127.0.0.1',
  user_agent VARCHAR(255) NOT NULL DEFAULT '',
  outcome ENUM('SUCCESS', 'FAILED_CREDENTIALS', 'BLOCKED_SQLI', 'LOCKED') NOT NULL,
  risk_score INT NOT NULL DEFAULT 0,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_login_history_customer (customer_id, created_at DESC),
  INDEX idx_login_history_created (created_at DESC)
) ENGINE=InnoDB;

-- 6. Admin Users
CREATE TABLE IF NOT EXISTS admin_users (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  admin_uid VARCHAR(36) NOT NULL UNIQUE,
  username VARCHAR(60) NOT NULL UNIQUE,
  email VARCHAR(160) NOT NULL UNIQUE,
  full_name VARCHAR(120) NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  role ENUM('SOC_ADMIN', 'SECURITY_ANALYST') NOT NULL DEFAULT 'SOC_ADMIN',
  status ENUM('ACTIVE', 'DISABLED') NOT NULL DEFAULT 'ACTIVE',
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 7. Security Events (Real-Time SOC Monitoring)
CREATE TABLE IF NOT EXISTS security_events (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  event_id VARCHAR(40) NOT NULL UNIQUE,
  banking_module VARCHAR(80) NOT NULL,
  request_method VARCHAR(12) NOT NULL,
  endpoint VARCHAR(160) NOT NULL,
  request_type VARCHAR(80) NOT NULL,
  actor_type ENUM('CUSTOMER', 'ADMIN', 'ANONYMOUS', 'SIMULATOR') NOT NULL DEFAULT 'ANONYMOUS',
  actor_id VARCHAR(64) NULL,
  source_ip VARCHAR(64) NOT NULL DEFAULT '127.0.0.1',
  risk_score INT NOT NULL DEFAULT 0,
  severity ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL DEFAULT 'LOW',
  attack_category VARCHAR(80) NOT NULL DEFAULT 'NONE',
  detection_result ENUM('SAFE', 'SUSPICIOUS', 'MALICIOUS') NOT NULL DEFAULT 'SAFE',
  prevention_action ENUM('ALLOWED', 'FLAGGED_AND_ALLOWED', 'REJECTED', 'BLOCKED_PRE_EXECUTION') NOT NULL DEFAULT 'ALLOWED',
  detected_patterns_json TEXT NOT NULL,
  explanation TEXT NOT NULL,
  parameterized_enforced BOOLEAN NOT NULL DEFAULT TRUE,
  is_simulation BOOLEAN NOT NULL DEFAULT FALSE,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_security_events_created (created_at DESC),
  INDEX idx_security_events_category (attack_category),
  INDEX idx_security_events_severity (severity),
  INDEX idx_security_events_module (banking_module)
) ENGINE=InnoDB;

-- 8. Security Alerts
CREATE TABLE IF NOT EXISTS security_alerts (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  alert_id VARCHAR(40) NOT NULL UNIQUE,
  event_id VARCHAR(40) NOT NULL,
  severity ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
  banking_module VARCHAR(80) NOT NULL,
  attack_category VARCHAR(80) NOT NULL,
  title VARCHAR(180) NOT NULL,
  description TEXT NOT NULL,
  action_taken VARCHAR(120) NOT NULL,
  status ENUM('OPEN', 'ACKNOWLEDGED', 'RESOLVED') NOT NULL DEFAULT 'OPEN',
  acknowledged_by VARCHAR(80) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_security_alerts_created (created_at DESC),
  INDEX idx_security_alerts_status (status)
) ENGINE=InnoDB;

-- 9. Attack Simulations
CREATE TABLE IF NOT EXISTS attack_simulations (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  simulation_id VARCHAR(40) NOT NULL UNIQUE,
  attack_category VARCHAR(80) NOT NULL,
  target_module VARCHAR(80) NOT NULL,
  payload_label VARCHAR(140) NOT NULL,
  sanitized_payload_preview VARCHAR(255) NOT NULL,
  is_malicious_expected BOOLEAN NOT NULL,
  detection_result ENUM('SAFE', 'SUSPICIOUS', 'MALICIOUS') NOT NULL,
  risk_score INT NOT NULL,
  severity ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
  prevention_result VARCHAR(80) NOT NULL,
  explanation TEXT NOT NULL,
  executed_by VARCHAR(80) NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_attack_simulations_created (created_at DESC)
) ENGINE=InnoDB;

-- 10. Vulnerability Assessments
CREATE TABLE IF NOT EXISTS vulnerability_assessments (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  check_code VARCHAR(40) NOT NULL UNIQUE,
  check_name VARCHAR(120) NOT NULL,
  category VARCHAR(80) NOT NULL,
  affected_module VARCHAR(100) NOT NULL,
  verification_type ENUM('AUTOMATED_RUNTIME', 'STATIC_CODE_SCAN', 'MANUAL_VERIFICATION') NOT NULL,
  status ENUM('PASS', 'WARN', 'FAIL', 'NEEDS_MANUAL_REVIEW') NOT NULL,
  severity ENUM('LOW', 'MEDIUM', 'HIGH', 'CRITICAL') NOT NULL,
  description TEXT NOT NULL,
  recommended_fix TEXT NOT NULL,
  last_checked_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

-- 11. Session Records
CREATE TABLE IF NOT EXISTS session_records (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  session_id VARCHAR(64) NOT NULL UNIQUE,
  subject_type ENUM('CUSTOMER', 'ADMIN') NOT NULL,
  subject_id BIGINT UNSIGNED NOT NULL,
  ip_address VARCHAR(64) NOT NULL DEFAULT '127.0.0.1',
  user_agent VARCHAR(255) NOT NULL DEFAULT '',
  is_revoked BOOLEAN NOT NULL DEFAULT FALSE,
  expires_at DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  INDEX idx_session_subject (subject_type, subject_id)
) ENGINE=InnoDB;

-- 12. Idempotency Records (Duplicate Transfer Prevention)
CREATE TABLE IF NOT EXISTS idempotency_records (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  idempotency_key VARCHAR(80) NOT NULL,
  customer_id BIGINT UNSIGNED NOT NULL,
  endpoint VARCHAR(120) NOT NULL,
  response_status INT NOT NULL,
  response_body TEXT NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  UNIQUE KEY uq_idempotency_customer_key (customer_id, idempotency_key, endpoint)
) ENGINE=InnoDB;

-- 13. Debit Cards
CREATE TABLE IF NOT EXISTS debit_cards (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  customer_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  card_number_masked VARCHAR(24) NOT NULL,
  card_last4 VARCHAR(4) NOT NULL,
  card_holder_name VARCHAR(120) NOT NULL,
  expiry_month VARCHAR(2) NOT NULL,
  expiry_year VARCHAR(4) NOT NULL,
  card_network ENUM('VISA_PLATINUM', 'RUPAY_SELECT') NOT NULL DEFAULT 'VISA_PLATINUM',
  status ENUM('ACTIVE', 'FROZEN') NOT NULL DEFAULT 'ACTIVE',
  daily_limit DECIMAL(15, 2) NOT NULL DEFAULT 100000.00,
  online_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  international_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  contactless_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  pin_hash VARCHAR(255) NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_cards_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  CONSTRAINT fk_cards_account FOREIGN KEY (account_id) REFERENCES bank_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

-- 14. Fixed Deposits
CREATE TABLE IF NOT EXISTS fixed_deposits (
  id BIGINT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
  fd_ref VARCHAR(40) NOT NULL UNIQUE,
  customer_id BIGINT UNSIGNED NOT NULL,
  account_id BIGINT UNSIGNED NOT NULL,
  principal_amount DECIMAL(15, 2) NOT NULL,
  interest_rate DECIMAL(5, 2) NOT NULL,
  tenure_months INT NOT NULL,
  maturity_amount DECIMAL(15, 2) NOT NULL,
  status ENUM('ACTIVE', 'CLOSED') NOT NULL DEFAULT 'ACTIVE',
  maturity_date DATETIME NOT NULL,
  created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT fk_fd_customer FOREIGN KEY (customer_id) REFERENCES customers(id) ON DELETE CASCADE,
  CONSTRAINT fk_fd_account FOREIGN KEY (account_id) REFERENCES bank_accounts(id) ON DELETE CASCADE
) ENGINE=InnoDB;

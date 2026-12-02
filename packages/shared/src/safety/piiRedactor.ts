/**
 * PII Redactor for Dewey RAG platform
 * Redacts emails, phone numbers, credit card numbers (with Luhn check), and government IDs (SSN, EIN).
 */

const EMAIL_REGEX = /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}\b/gi;
const US_SSN_REGEX = /\b\d{3}-\d{2}-\d{4}\b/g;
const US_EIN_REGEX = /\b\d{2}-\d{7}\b/g;

// International and domestic phone numbers: e.g. +1-555-123-4567, (555) 123-4567, 555-123-4567, +44 20 7946 0958
const PHONE_REGEX = /(?:\+?\d{1,3}[-.\s]?)?(?:\(?\d{3}\)?[-.\s]?)?\d{3}[-.\s]?\d{4}\b/g;

// Credit card candidate regex: 13-19 digits, optionally separated by spaces or hyphens
const CARD_CANDIDATE_REGEX = /\b(?:\d[ -]*?){13,19}\b/g;

/**
 * Validates a numeric string using the standard Luhn algorithm (mod 10).
 */
export function isValidLuhn(cardNumber: string): boolean {
  const digits = cardNumber.replace(/\D/g, '');
  if (digits.length < 13 || digits.length > 19) {
    return false;
  }

  let sum = 0;
  let shouldDouble = false;

  for (let i = digits.length - 1; i >= 0; i--) {
    let digit = parseInt(digits.charAt(i), 10);
    if (shouldDouble) {
      digit *= 2;
      if (digit > 9) digit -= 9;
    }
    sum += digit;
    shouldDouble = !shouldDouble;
  }

  return sum % 10 === 0;
}

export interface RedactPIIOptions {
  redactEmails?: boolean;
  redactPhones?: boolean;
  redactCards?: boolean;
  redactGovIds?: boolean;
}

export interface RedactPIIResult {
  redactedText: string;
  hasPII: boolean;
  detectedTypes: ('email' | 'phone' | 'card' | 'gov_id')[];
}

/**
 * Redacts PII from text, returning the sanitized string and audit info.
 */
export function redactPII(text: string, options: RedactPIIOptions = {}): RedactPIIResult {
  const {
    redactEmails = true,
    redactPhones = true,
    redactCards = true,
    redactGovIds = true,
  } = options;

  let result = text;
  const detectedTypes = new Set<'email' | 'phone' | 'card' | 'gov_id'>();

  // 1. Credit Cards (process before phones to avoid partial phone match on digits)
  if (redactCards) {
    result = result.replace(CARD_CANDIDATE_REGEX, match => {
      const cleanDigits = match.replace(/\D/g, '');
      // Ensure length matches major card schemes (13 to 19 digits) and passes Luhn
      if (cleanDigits.length >= 13 && cleanDigits.length <= 19 && isValidLuhn(cleanDigits)) {
        detectedTypes.add('card');
        return '[CARD_REDACTED]';
      }
      return match;
    });
  }

  // 2. Government IDs (SSN / EIN)
  if (redactGovIds) {
    if (US_SSN_REGEX.test(result)) {
      detectedTypes.add('gov_id');
      result = result.replace(US_SSN_REGEX, '[GOV_ID_REDACTED]');
    }
    if (US_EIN_REGEX.test(result)) {
      detectedTypes.add('gov_id');
      result = result.replace(US_EIN_REGEX, '[GOV_ID_REDACTED]');
    }
  }

  // 3. Emails
  if (redactEmails) {
    if (EMAIL_REGEX.test(result)) {
      detectedTypes.add('email');
      result = result.replace(EMAIL_REGEX, '[EMAIL_REDACTED]');
    }
  }

  // 4. Phone Numbers
  if (redactPhones) {
    result = result.replace(PHONE_REGEX, match => {
      // Exclude matches that are already redaction placeholders or short timestamps
      if (match.includes('[') || match.includes(']')) return match;
      const digitsOnly = match.replace(/\D/g, '');
      if (digitsOnly.length >= 10 && digitsOnly.length <= 15) {
        detectedTypes.add('phone');
        return '[PHONE_REDACTED]';
      }
      return match;
    });
  }

  return {
    redactedText: result,
    hasPII: detectedTypes.size > 0,
    detectedTypes: Array.from(detectedTypes),
  };
}

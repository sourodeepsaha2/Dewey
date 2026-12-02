import { redactPII, isValidLuhn } from './piiRedactor';

describe('PII Redactor', () => {
  it('validates card numbers correctly using Luhn algorithm', () => {
    // Standard test card numbers (Visa, Mastercard test format)
    expect(isValidLuhn('4532015112830366')).toBe(true);
    expect(isValidLuhn('4532-0151-1283-0366')).toBe(true);
    expect(isValidLuhn('4532 0151 1283 0366')).toBe(true);
    // Invalid card number (fails Luhn)
    expect(isValidLuhn('4532015112830367')).toBe(false);
    expect(isValidLuhn('1234567890123')).toBe(false);
  });

  it('redacts email addresses cleanly', () => {
    const input = 'Contact john.doe@example.com or admin_support@company.co.uk for assistance.';
    const result = redactPII(input);

    expect(result.hasPII).toBe(true);
    expect(result.detectedTypes).toContain('email');
    expect(result.redactedText).toBe(
      'Contact [EMAIL_REDACTED] or [EMAIL_REDACTED] for assistance.',
    );
  });

  it('redacts US and international phone numbers', () => {
    const input = 'Call us at (555) 123-4567 or mobile +1-800-555-0199 or direct 555-876-5432.';
    const result = redactPII(input);

    expect(result.hasPII).toBe(true);
    expect(result.detectedTypes).toContain('phone');
    expect(result.redactedText).toContain('[PHONE_REDACTED]');
    expect(result.redactedText).not.toContain('(555) 123-4567');
    expect(result.redactedText).not.toContain('+1-800-555-0199');
    expect(result.redactedText).not.toContain('555-876-5432');
  });

  it('redacts valid credit card numbers while preserving normal numbers', () => {
    const input = 'Paid using Visa 4532-0151-1283-0366. Order count was 4532 items.';
    const result = redactPII(input);

    expect(result.hasPII).toBe(true);
    expect(result.detectedTypes).toContain('card');
    expect(result.redactedText).toContain('Paid using Visa [CARD_REDACTED].');
    expect(result.redactedText).toContain('Order count was 4532 items.');
  });

  it('redacts US Social Security Numbers and EINs', () => {
    const input = 'Employee SSN is 123-45-6789 and Company Tax ID is 12-3456789.';
    const result = redactPII(input);

    expect(result.hasPII).toBe(true);
    expect(result.detectedTypes).toContain('gov_id');
    expect(result.redactedText).toBe(
      'Employee SSN is [GOV_ID_REDACTED] and Company Tax ID is [GOV_ID_REDACTED].',
    );
  });

  it('redacts multiple PII types simultaneously in a single text', () => {
    const input =
      'User: Alice (alice@test.org, phone: +1-555-432-1098), SSN: 987-65-4321, Card: 4532015112830366.';
    const result = redactPII(input);

    expect(result.detectedTypes).toEqual(
      expect.arrayContaining(['email', 'phone', 'card', 'gov_id']),
    );
    expect(result.redactedText).toBe(
      'User: Alice ([EMAIL_REDACTED], phone: [PHONE_REDACTED]), SSN: [GOV_ID_REDACTED], Card: [CARD_REDACTED].',
    );
  });
});

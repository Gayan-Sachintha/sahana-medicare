import { describe, expect, it } from 'vitest';
import { maskPhone, normalizePhone, toIntl } from '../src/lib/phone.js';
import { addDays, dayOfWeek, fromMinutes, toMinutes } from '../src/lib/dates.js';
import { splitFee } from '../src/lib/money.js';
import { detectLanguage, hasDangerSigns } from '../src/services/chatbot/safety.js';
import { tokenize } from '../src/services/chatbot/rag.js';
import { fallbackWait } from '../src/services/ml.js';

describe('phone numbers', () => {
  it('normalises Sri Lankan formats', () => {
    expect(normalizePhone('+94 77 123 4567')).toBe('0771234567');
    expect(normalizePhone('94771234567')).toBe('0771234567');
    expect(normalizePhone('771234567')).toBe('0771234567');
    expect(normalizePhone('077-123-4567')).toBe('0771234567');
    expect(toIntl('0771234567')).toBe('94771234567');
    expect(maskPhone('0771234567')).toBe('077 *** 4567');
  });
});

describe('dates and times', () => {
  it('adds days across month and year ends', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
    expect(addDays('2028-03-01', -1)).toBe('2028-02-29');
  });
  it('converts minutes', () => {
    expect(toMinutes('16:30')).toBe(990);
    expect(fromMinutes(990)).toBe('16:30');
    expect(dayOfWeek('2026-12-06')).toBe(0); // Sunday
  });
});

describe('fee split', () => {
  it('gives the doctor their percent and the hospital the rest, to the cent', () => {
    const s = splitFee(3500, 70);
    expect(s.doctorFee + s.hospitalFee).toBe(3500);
    expect(s.doctorFee).toBe(2450);
    const odd = splitFee(1000, 33.33);
    expect(Math.round((odd.doctorFee + odd.hospitalFee) * 100)).toBe(100000);
  });
});

describe('chatbot safety', () => {
  it('finds danger signs in English, Sinhala, Tamil and Singlish', () => {
    expect(hasDangerSigns('I have CHEST PAIN since morning')).toBe(true);
    expect(hasDangerSigns('මට පපුවේ වේදනාව තියෙනවා')).toBe(true);
    expect(hasDangerSigns('எனக்கு நெஞ்சு வலி')).toBe(true);
    expect(hasDangerSigns('mata papuwe amaru')).toBe(true);
    expect(hasDangerSigns('I have a mild cough')).toBe(false);
  });
  it('detects the language of a message', () => {
    expect(detectLanguage('මට උණ', 'en')).toBe('si');
    expect(detectLanguage('எனக்கு காய்ச்சல்', 'en')).toBe('ta');
    expect(detectLanguage('mata una thiyenawa', 'si')).toBe('si');
    expect(detectLanguage('I have fever', 'si')).toBe('en');
  });
});

describe('RAG tokenizer', () => {
  it('keeps Sinhala and Tamil words and drops English stop words', () => {
    expect(tokenize('What are the OPD hours?')).toEqual(['opd', 'hours']);
    expect(tokenize('OPD වේලාවන් මොනවද')).toContain('වේලාවන්');
    expect(tokenize('மருத்துவர் நேரம்')).toEqual(['மருத்துவர்', 'நேரம்']);
  });
});

describe('queue fallback formula', () => {
  it('is patients ahead x minutes / doctors', () => {
    expect(fallbackWait({ patients_ahead: 10, doctors_on_duty: 2, avg_consult_mins: 6, hour: 9, weekday: 1, priority: 0, is_holiday: 0, arrivals_last_hour: 0 })).toBe(30);
    expect(fallbackWait({ patients_ahead: 0, doctors_on_duty: 0, avg_consult_mins: 6, hour: 9, weekday: 1, priority: 0, is_holiday: 0, arrivals_last_hour: 0 })).toBe(0);
  });
});

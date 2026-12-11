import { describe, expect, it } from 'vitest';
import { makeDefaultHousePractice } from '@/rules/housePractice';
import { MAX_HOUSE_INSTRUCTIONS, houseInstructions } from './houseInstructions';

describe('house practice instructions for the AI', () => {
  const hp = makeDefaultHousePractice();

  it('builds a nitrogen leak test brief with the injection point and the worked example', () => {
    const text = houseInstructions(hp, 'nitrogen');
    expect(text).toContain('Test type: nitrogen leak test.');
    expect(text).toContain(`- Nitrogen injection point (suggest as fill): ${hp.pointUse.injection}`);
    expect(text).toContain('Worked example, a nitrogen leak test pack across three sheets:');
    expect(text).not.toContain('- Drain:');
    expect(text).not.toContain('- Fill point:');
  });

  it('builds a hydrotest brief with drains and the fill point', () => {
    const text = houseInstructions(hp, 'inhibited water');
    expect(text).toContain('Test type: hydrotest with inhibited water.');
    expect(text).toContain(`- Drain: ${hp.pointUse.drain}`);
    expect(text).toContain(`- Fill point: ${hp.pointUse.fill}`);
    expect(text).toContain('Typical hydrotest pack:');
  });

  it('leaves out points with no guidance, never carries a test pressure, and stays short', () => {
    const blank = { ...hp, pointUse: { ...hp.pointUse, recorder: '  ' } };
    expect(houseInstructions(blank, 'inhibited water')).not.toContain('- Recorder:');
    expect(houseInstructions(hp, 'nitrogen')).not.toMatch(/barg|psi/i);
    const long = { ...hp, pointUse: { ...hp.pointUse, valve: 'x'.repeat(9000) } };
    expect(houseInstructions(long, 'nitrogen').length).toBe(MAX_HOUSE_INSTRUCTIONS);
  });
});

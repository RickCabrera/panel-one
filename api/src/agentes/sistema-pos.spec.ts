import { sistemaPos } from './sistema-pos';

describe('sistemaPos', () => {
  it('el agente de SoftRestaurant reporta X.Y.Z(+commit)', () => {
    expect(sistemaPos('0.1.2')).toBe('softrestaurant');
    expect(sistemaPos('1.4.0+a8ef6e5')).toBe('softrestaurant');
  });

  it('Yo Atiendo se identifica con yo-atiendo-X.Y.Z', () => {
    expect(sistemaPos('yo-atiendo-0.1.0')).toBe('yo_atiendo');
  });

  it('sin heartbeat no se sabe', () => {
    expect(sistemaPos(null)).toBeNull();
    expect(sistemaPos(undefined)).toBeNull();
  });
});

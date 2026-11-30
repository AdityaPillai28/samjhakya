import { describe, expect, it } from 'vitest';
import { bytesToBase64, downsampleTo16k, encodeWav16k } from './wav';

describe('WAV encoder for Sarvam / Bhashini STT', () => {
  it('downsamples 48 kHz float samples to 16 kHz', () => {
    const src = new Float32Array(4800).fill(0.25);
    const out = downsampleTo16k(src, 48000);
    expect(out.length).toBe(1600);
    expect(out[0]).toBeCloseTo(0.25, 4);
  });

  it('produces a valid RIFF/WAVE 16 kHz mono 16-bit PCM header and payload', () => {
    const chunk = new Float32Array(1600);
    chunk[0] = 1.5; // should clamp cleanly
    chunk[1] = -1.5;
    const wav = encodeWav16k([chunk], 16000);
    const view = new DataView(wav.buffer);
    const tag = (offset: number) => String.fromCharCode(wav[offset], wav[offset + 1], wav[offset + 2], wav[offset + 3]);

    expect(tag(0)).toBe('RIFF');
    expect(tag(8)).toBe('WAVE');
    expect(tag(12)).toBe('fmt ');
    expect(tag(36)).toBe('data');
    expect(view.getUint16(22, true)).toBe(1); // mono
    expect(view.getUint32(24, true)).toBe(16000); // sample rate
    expect(view.getUint16(34, true)).toBe(16); // bits per sample
    expect(view.getUint32(40, true)).toBe(1600 * 2);
    expect(view.getInt16(44, true)).toBe(0x7fff);
    expect(view.getInt16(46, true)).toBe(-0x8000);

    const b64 = bytesToBase64(wav.subarray(0, 4));
    expect(Buffer.from(b64, 'base64').toString('ascii')).toBe('RIFF');
  });
});

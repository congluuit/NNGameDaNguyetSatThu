"""Sinh bộ SFX đợt đầu cho NANO Sát Thủ bằng tổng hợp thủ tục (numpy, scipy, soundfile).

Chạy:
    python tools/sfx/gen_sfx.py                    # sinh lại toàn bộ
    python tools/sfx/gen_sfx.py hit_crit dash      # chỉ sinh các âm này (manifest được gộp)
    python tools/sfx/gen_sfx.py --wav              # xuất WAV 16 bit thay vì OGG
    python tools/sfx/gen_sfx.py --list             # liệt kê tên âm

Mọi âm dùng seed cố định nên chạy lại cho kết quả y hệt.
Đầu ra: public/assets/sfx/ (tính theo vị trí script), mono 44,1 kHz, đỉnh khoảng -3 dBFS,
kèm manifest.json. Sau khi ghi, script đọc lại từng file để đo và kiểm tra chất lượng.
"""

import sys

sys.dont_write_bytecode = True

import argparse
import json
import os
import re

import numpy as np

from sfxcore import (
    SR, boom, bp, chain_rattle, contour, crackles, env_ad, env_hump, finish, finish_loop, fm_bell, fm_tone,
    formant, gong, grains, harmonic_source, hp, jitter_curve, lp, n_samples, noise, norm, partials, periodic_render,
    place, reverb, rng_for, roar_voice, saturate, sine_sweep, svf, tvec, wood_tick,
)

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(os.path.dirname(HERE))
DEFAULT_OUT = os.path.join(ROOT, "public", "assets", "sfx")

# Bảng đăng ký: tên -> thông số. Hàm âm nhận (v, rng), v là chỉ số biến thể từ 0.
SOUNDS = {}


def sfx(name, seed, variants=3, volume=0.7, cooldown=50, max_dur=1.0, category="misc", pick="random", loop=False):
    """Đăng ký một hàm âm. max_dur là ngưỡng kiểm tra 'dài bất thường'."""
    def deco(fn):
        SOUNDS[name] = dict(fn=fn, seed=seed, variants=variants, volume=volume, cooldown=cooldown,
                            max_dur=max_dur, category=category, pick=pick, loop=loop)
        return fn
    return deco


def pick(v, *opts):
    return opts[v % len(opts)]


# Khối riêng của game này

def blade_swish(rng, dur, f_start, f_peak, f_end, q=3.0, peak=0.4, edge=0.35, whistle=0.04, low=0.12):
    """Tiếng vút lưỡi kiếm mỏng: dải nhiễu hẹp quét lên rồi xuống, thêm lớp xé gió ở mép lưỡi."""
    fc = contour(dur, [(0, f_start), (peak, f_peak), (1, f_end)])
    body = svf(noise(dur, rng), fc, q)
    edge_l = svf(noise(dur, rng), np.minimum(fc * 2.1, 17000), q * 1.7)
    wh = sine_sweep(dur, fc * 1.01) * whistle
    x = (body + edge_l * edge + wh) * env_hump(dur, peak, 1.8)
    if low:
        x = x + lp(noise(dur, rng), 500) * env_hump(dur, min(peak + 0.05, 0.9), 2.2) * low
    return x


def blade_ring(rng, dur, base, decay=0.08, detune=0.004):
    """Tiếng 'tsing' của lưỡi cong: partial kim loại cao, tắt nhanh."""
    return partials(dur, base, [1.0, 1.48, 2.21, 2.93], [1, 0.55, 0.32, 0.18],
                    [decay, decay * 0.7, decay * 0.5, decay * 0.35], rng, detune=detune, attack=0.002)


def mini_cut(rng, dur, f_lo, f_hi):
    fc = contour(dur, [(0, f_lo), (0.3, f_hi), (1, f_lo)])
    s = svf(noise(dur, rng), fc, 2.5) * env_ad(dur, 0.002, 0.025)
    c = hp(noise(dur, rng), 3500) * env_ad(dur, 0.0005, 0.006)
    th = sine_sweep(dur, contour(dur, [(0, 220), (1, 90)])) * env_ad(dur, 0.001, 0.02)
    return s + c * 0.5 + th * 0.5


def blood_splat(rng, dur, lo=300, hi=1600, decay=0.07):
    """Tiếng ướt: nhiễu dải trung, biên độ lổn nhổn nhanh."""
    wet = bp(noise(dur, rng), lo, hi) * (0.55 + 0.45 * jitter_curve(dur, rng, 90))
    return wet * env_ad(dur, 0.003, decay)


def heartbeat(rng, dur, pitch=1.0, decay=0.09):
    f = contour(dur, [(0, 85 * pitch), (0.15, 48 * pitch), (1, 42 * pitch)])
    x = sine_sweep(dur, f) * env_ad(dur, 0.004, decay)
    x += lp(noise(dur, rng), 250) * env_ad(dur, 0.002, decay * 0.4) * 0.6
    return x


# Đòn đánh của nhân vật

@sfx("swing_light", 100, volume=0.55, cooldown=40, max_dur=0.3, category="player")
def swing_light(v, rng):
    dur, f0, f1, f2, q, pk, ring_f = pick(v, (0.15, 1400, 5200, 2200, 3.2, 0.35, 3900),
                                          (0.13, 1750, 6300, 2700, 3.7, 0.30, 4500),
                                          (0.17, 1150, 4500, 1800, 2.9, 0.44, 3400))
    x = blade_swish(rng, dur, f0, f1, f2, q=q, peak=pk, edge=0.4, low=0.1)
    ring = blade_ring(rng, dur, ring_f, decay=0.05) * env_ad(dur, 0.01, 0.06)
    place(x, ring, dur * pk * 0.8, 0.05)
    x = reverb(x, rng, rt=0.15, wet=0.08, tone=7000)
    return finish(x, fade_in=0.001, fade_out=0.012)


@sfx("swing_heavy", 110, volume=0.65, cooldown=60, max_dur=0.5, category="player")
def swing_heavy(v, rng):
    dur, off, f1, q, spin = pick(v, (0.28, 0.045, 4200, 2.4, 7.0), (0.31, 0.06, 3700, 2.2, 6.0), (0.26, 0.035, 4700, 2.7, 8.5))
    total = dur + off + 0.02
    out = np.zeros(n_samples(total))
    # hai lưỡi quét lệch nhau vài chục ms: song kiếm chứ không phải một vũ khí nặng
    place(out, blade_swish(rng, dur, 700, f1, 1300, q=q, peak=0.45, edge=0.35, low=0.28), 0.0, 1.0)
    place(out, blade_swish(rng, dur, 850, f1 * 1.18, 1600, q=q * 1.1, peak=0.42, edge=0.4, low=0.15), off, 0.8)
    t = tvec(total)
    out *= 0.8 + 0.2 * np.sin(2 * np.pi * spin * t - np.pi / 2)
    ring = blade_ring(rng, 0.2, f1 * 0.85, decay=0.06)
    place(out, ring, off + dur * 0.4, 0.04)
    x = saturate(norm(out), 1.3)
    x = reverb(x, rng, rt=0.28, wet=0.13, tone=6000)
    return finish(x, fade_in=0.002, fade_out=0.025)


@sfx("hit_flesh", 130, volume=0.6, cooldown=45, max_dur=0.35, category="hit")
def hit_flesh(v, rng):
    dur, th_hi, th_lo, slice_lo, crunch_c, wet_hi = pick(v, (0.2, 170, 70, 3800, 1200, 1500),
                                                         (0.22, 150, 62, 4500, 1550, 1900),
                                                         (0.24, 195, 80, 3200, 950, 1200))
    thump = sine_sweep(dur, contour(dur, [(0, th_hi), (0.3, th_lo), (1, th_lo * 0.9)])) * env_ad(dur, 0.002, 0.045)
    slice_ = hp(noise(dur, rng), slice_lo, order=3) * env_ad(dur, 0.0008, 0.016)
    crunch = svf(noise(dur, rng), contour(dur, [(0, crunch_c * 1.4), (1, crunch_c * 0.7)]), 1.8) * env_ad(dur, 0.002, 0.045)
    wet = blood_splat(rng, dur, 250, wet_hi, 0.06)
    # loa điện thoại gần như không phát dưới 150 Hz: giữ thân vừa phải, để lớp giòn gánh phần nghe thấy
    x = thump * 0.7 + slice_ * 0.55 + crunch * 1.2 + wet * 1.0
    x = lp(saturate(norm(x), 2.2), 10000)
    x = reverb(x, rng, rt=0.2, wet=0.1, tone=4500)
    return finish(x, fade_in=0.0008, fade_out=0.02, max_dur=dur)


@sfx("hit_armor", 140, volume=0.6, cooldown=45, max_dur=0.6, category="hit")
def hit_armor(v, rng):
    dur = 0.4
    base, ratios = pick(v, (1350, [1.0, 1.41, 2.03, 2.74, 3.62, 4.91]),
                        (1580, [1.0, 1.33, 1.97, 2.61, 3.48, 4.4]),
                        (1150, [1.0, 1.52, 2.17, 2.86, 3.9, 5.2]))
    ring = partials(dur, base, ratios, [1, 0.75, 0.6, 0.45, 0.3, 0.2], [0.13, 0.1, 0.075, 0.055, 0.04, 0.03],
                    rng, detune=0.004, attack=0.0006)
    click = hp(noise(dur, rng), 4000, order=3) * env_ad(dur, 0.0004, 0.005)
    thump = sine_sweep(dur, contour(dur, [(0, 240), (0.2, 110), (1, 100)])) * env_ad(dur, 0.001, 0.03)
    scrape = svf(noise(dur, rng), contour(dur, [(0, 5500), (1, 2500)]), 4.0) * env_ad(dur, 0.001, 0.035)
    sparks = crackles(dur, rng, 7, 0.005, 0.08, 0.4)
    x = norm(ring) * 0.7 + click * 0.6 + thump * 0.7 + scrape * 0.5 + sparks
    x = saturate(x, 1.3)
    x = reverb(x, rng, rt=0.32, wet=0.16, tone=7000)
    return finish(x, fade_in=0.0005, fade_out=0.05)


@sfx("hit_crit", 150, volume=1.0, cooldown=80, max_dur=0.9, category="hit")
def hit_crit(v, rng):
    dur = 0.75
    ring_f, b_hi, b_lo, gap = pick(v, (2300, 130, 45, 0.045), (2550, 145, 50, 0.035), (2100, 120, 42, 0.055))
    out = np.zeros(n_samples(dur))
    # lớp va đập: thân trầm, nứt sắc, nhiễu nổ ngắn
    imp = boom(dur, b_hi, b_lo, 0.14)
    punch = bp(noise(dur, rng), 150, 520) * env_ad(dur, 0.002, 0.06)
    crack = hp(noise(dur, rng), 2500, order=3) * env_ad(dur, 0.0005, 0.02)
    blast = svf(noise(dur, rng), contour(dur, [(0, 7000), (0.1, 2000), (1, 300)]), 0.8, "low") * env_ad(dur, 0.002, 0.08)
    wet = blood_splat(rng, dur, 300, 1800, 0.09)
    place(out, saturate(norm(imp * 1.3 + punch + crack * 0.7 + blast * 0.8 + wet * 0.8), 2.6), 0.0, 1.0)
    # tiếng 'shing' kim loại kéo dài, có phách giữa hai partial gần nhau
    shing = partials(dur, ring_f, [1.0, 1.47, 2.09, 2.56, 3.39], [1, 0.8, 0.6, 0.45, 0.3],
                     [0.32, 0.26, 0.2, 0.15, 0.1], rng, detune=0.003, attack=0.002)
    shing += partials(dur, ring_f * 1.007, [1.0, 2.09], [0.6, 0.3], [0.3, 0.2], rng)
    scrape = svf(noise(dur, rng), contour(dur, [(0, 4000), (0.12, 9000), (1, 6000)]), 5.0) * env_ad(dur, 0.003, 0.05)
    place(out, norm(shing) * 0.7 + scrape * 0.5, 0.0, 1.0)
    # nhát lưỡi thứ hai đuổi theo: song kiếm
    place(out, mini_cut(rng, 0.12, 2500, 7500), gap, 0.5)
    # đuôi tối: một nốt trầm rền
    dark = sine_sweep(dur, contour(dur, [(0, 82), (1, 70)])) * env_ad(dur, 0.01, 0.25) * 0.25
    out += dark
    # nén cả khối cho dày hơn đòn thường
    out = saturate(norm(out), 1.8)
    x = reverb(out, rng, rt=0.7, wet=0.25, tone=6000)
    return finish(x, fade_in=0.0006, fade_out=0.08, max_dur=0.85)


@sfx("dash", 170, volume=0.55, cooldown=80, max_dur=0.5, category="player")
def dash(v, rng):
    dur, f_lo, f_pk, pk, shadow_f = pick(v, (0.32, 450, 2500, 0.5, 600), (0.29, 520, 2900, 0.45, 750), (0.35, 380, 2200, 0.55, 520))
    t = tvec(dur)
    fc = contour(dur, [(0, f_lo), (pk, f_pk), (1, f_lo * 1.4)])
    # hai lớp gió lệch nhau chút ít tạo hiệu ứng phase như lướt qua
    air = svf(noise(dur, rng), fc, 1.2) + 0.7 * svf(noise(dur, rng), fc * 1.13, 1.6)
    air *= env_hump(dur, pk, 1.4)
    # bóng tối: tiếng thì thào trầm qua formant, đến sớm hơn và mất ngay
    sh_fc = contour(dur, [(0, shadow_f), (1, shadow_f * 1.6)])
    whisper = formant(noise(dur, rng), [sh_fc, sh_fc * 2.3], [5.0, 7.0], [1.0, 0.5]) * env_hump(dur, pk * 0.8, 1.5)
    low = lp(noise(dur, rng), 260, order=3) * env_hump(dur, pk, 1.8)
    swoop = sine_sweep(dur, contour(dur, [(0, 140), (1, 60)])) * env_hump(dur, pk, 2.0) * 0.25
    x = air * 0.9 + norm(whisper) * 0.35 + low * 0.5 + swoop
    x *= 0.9 + 0.1 * np.sin(2 * np.pi * 23 * t)
    x = reverb(x, rng, rt=0.25, wet=0.14, tone=4500)
    return finish(x, fade_in=0.004, fade_out=0.03)


# Skill

@sfx("skill_crescent", 200, volume=0.75, cooldown=120, max_dur=1.3, category="skill")
def skill_crescent(v, rng):
    dur = 0.85
    fw, wscale, fm_ratio = pick(v, (1, 1.0, 1.41), (1, 1.12, 1.5), (1, 0.9, 1.33))
    out = np.zeros(n_samples(dur))
    place(out, blade_swish(rng, 0.16, 1500, 6000, 2500, q=3.0, peak=0.35, edge=0.4, low=0.1), 0.0, 0.8)
    d = dur - 0.05
    t = tvec(d)
    # sóng kiếm: giai điệu hú lên rồi chùng xuống như vành trăng khuyết bay xa
    f = contour(d, [(0, 650 * wscale), (0.22, 1350 * wscale), (1, 480 * wscale)])
    sing = fm_tone(d, f, fm_ratio, 0.9 * np.exp(-t / 0.3))
    band = svf(noise(d, rng), f * 2.0, 6.0)
    wind = svf(noise(d, rng), contour(d, [(0, 900), (0.25, 2600), (1, 700)]), 1.4)
    e = env_ad(d, 0.035, 0.28)
    closing = contour(d, [(0, 9000), (1, 1400)])
    wave = svf((sing * 0.35 + band * 0.9 + wind * 0.8) * e, closing, 0.8, "low")
    hum = norm(harmonic_source(np.full(len(t), 78.0 * wscale), max_freq=2000, tilt=1.5)) * env_ad(d, 0.02, 0.18) * 0.3
    shimmer = grains(d, rng, 18, 0.03, 0.45, 5000, 10000, glen=(0.004, 0.012), decay_tau=0.25, gain=0.25)
    place(out, wave + hum + shimmer, 0.05, 1.0)
    x = reverb(out, rng, rt=0.6, wet=0.25, tone=5500)
    return finish(x, fade_in=0.002, fade_out=0.1)


@sfx("skill_blink", 210, volume=0.75, cooldown=100, max_dur=0.8, category="skill")
def skill_blink(v, rng):
    vd, gap, f_top, cut_hi = pick(v, (0.12, 0.05, 6500, 7500), (0.1, 0.035, 7500, 8500), (0.14, 0.065, 5500, 6500))
    dur = 0.6
    out = np.zeros(n_samples(dur))
    # biến mất: phồng lên rồi cắt phụt như tiếng đảo ngược
    t = tvec(vd)
    swell = (t / vd) ** 2.5 * np.clip((vd - t) / 0.01, 0, 1)
    fc = contour(vd, [(0, 1300), (1, f_top)])
    air = svf(noise(vd, rng), fc, 3.0)
    tone = sine_sweep(vd, contour(vd, [(0, 800), (1, 2300)])) * 0.25
    suck = lp(noise(vd, rng), 400) * 0.5
    place(out, (air + tone + suck) * swell, 0.0, 0.8)
    # hiện ra sau lưng và chém
    st = vd + gap
    d = dur - st
    slit = svf(noise(d, rng), contour(d, [(0, 3500), (0.3, cut_hi), (1, 4500)]), 4.0) * env_ad(d, 0.003, 0.035)
    ping = partials(d, 3100, [1.0, 1.53, 2.37], [1, 0.6, 0.3], [0.06, 0.04, 0.025], rng, attack=0.002) * 0.3
    thud = boom(d, 170, 70, 0.05) * 0.8
    wet = blood_splat(rng, d, 300, 1400, 0.05) * 0.5
    place(out, slit + ping + thud + wet, st, 1.0)
    place(out, mini_cut(rng, 0.1, 2200, 6000), st + 0.03, 0.45)
    x = reverb(out, rng, rt=0.35, wet=0.18, tone=7000)
    return finish(x, fade_in=0.002, fade_out=0.05)


@sfx("skill_whirl", 220, variants=1, volume=0.6, cooldown=0, max_dur=1.55, category="skill", pick="loop", loop=True)
def skill_whirl(v, rng):
    period = 1.5
    per_rev = 0.25  # 4 vòng mỗi giây, 6 vòng mỗi chu kỳ lặp

    # nhiễu tuần hoàn: một đoạn dài period, lặp lại
    def pnoise(reps):
        return np.tile(noise(period, rng), reps)

    def build(total, reps):
        t = tvec(total)
        n = len(t)
        spin = np.sin(2 * np.pi * (1 / per_rev) * t)
        # nền gió xoáy: tâm lọc quay theo nhịp xoay
        fc = 1000 * (1 + 0.45 * spin)
        bed = svf(pnoise(reps)[:n], fc, 1.8)
        # 72 Hz: đúng 108 chu kỳ trong 1,5 giây nên nối không lệch pha
        hum = norm(harmonic_source(np.full(n, 72.0), max_freq=1800, tilt=1.4)) * (0.6 + 0.4 * spin)
        low = lp(pnoise(reps)[:n], 300, order=3)
        out = bed * 0.5 + hum * 0.18 + low * 0.35
        # mỗi vòng có hai lưỡi lướt qua, mỗi lưỡi là một tiếng vút
        sw = np.zeros(n)
        per_period = int(round(period / per_rev)) * 2
        base_events = []
        erng = rng_for(2201)
        for k in range(per_period):
            f_pk = 3300 if k % 2 == 0 else 4200
            f_pk *= erng.uniform(0.92, 1.08)
            base_events.append(blade_swish(erng, 0.15, 900, f_pk, 1500, q=2.6, peak=0.5, edge=0.35, low=0.08))
        for r in range(reps):
            for k, ev in enumerate(base_events):
                st = r * period + k * per_rev / 2
                place(sw, ev, st, 0.9 if k % 2 == 0 else 0.75)
                # tiếng vút cuối có thể tràn qua mốc chu kỳ, cuộn về đầu để vòng lặp khép kín
                if st + len(ev) / SR > total:
                    place(sw, ev[n - int(round(st * SR)):], 0.0, 0.9 if k % 2 == 0 else 0.75)
        out = out + sw
        out = saturate(norm(out), 1.4)
        return reverb(out, rng_for(2202), rt=0.35, wet=0.16, tone=5000, tail=False)

    return finish_loop(periodic_render(period, build))


# Chiêu cuối

@sfx("ult_start", 300, variants=1, volume=0.95, cooldown=500, max_dur=3.2, category="ult")
def ult_start(v, rng):
    dur = 2.8
    hit_t = 0.55
    t = tvec(dur)
    out = np.zeros_like(t)
    # hút vào: nhiễu tối phồng lên và hợp âm nghịch tai trầm
    swell = np.clip(t / hit_t, 0, 1) ** 3 * (t < hit_t)
    dark = lp(noise(dur, rng), 650, order=3) * swell * 1.4
    rise = svf(noise(dur, rng), contour(dur, [(0, 1500), (hit_t / dur, 6000), (1, 6000)]), 2.0) * swell ** 1.5 * 0.5
    chord = 0.0
    for f in (55.0, 58.27, 82.41):
        chord = chord + harmonic_source(np.full(len(t), f), max_freq=2200, tilt=1.1)
    chord = saturate(norm(chord), 2.5) * (np.clip(t / hit_t, 0, 1) ** 2 * np.exp(-np.maximum(t - hit_t, 0) / 0.6))
    out += dark + rise + chord * 0.45
    # bùng: cú dậm rất trầm, chiêng trầm, nứt
    hd = dur - hit_t
    imp = boom(hd, 95, 34, 0.45, 28) * 1.4
    imp += sine_sweep(hd, 41.0) * env_ad(hd, 0.01, 0.8) * 0.5
    imp += hp(noise(hd, rng), 2000, order=3) * env_ad(hd, 0.0005, 0.02) * 0.5
    imp += svf(noise(hd, rng), contour(hd, [(0, 6000), (0.08, 1500), (1, 150)]), 0.8, "low") * env_ad(hd, 0.002, 0.2)
    imp = saturate(norm(imp), 2.6)
    g = gong(hd, rng, base=82.0, drop=0.94, decay=2.4)
    # dàn hợp xướng trầm 'a' dâng lên sau cú đánh: trăng máu hiện ra
    f0 = np.full(n_samples(hd), 110.0)
    choir = 0.0
    for det in (-0.007, 0.0, 0.006):
        choir = choir + harmonic_source(f0 * (1 + det) * (1 + 0.005 * np.sin(2 * np.pi * (4.6 + det * 300) * tvec(hd))),
                                        max_freq=3500, tilt=1.1)
    choir = formant(choir, [700, 1100, 2500], [5.0, 6.0, 8.0], [1.0, 0.55, 0.15])
    th = tvec(hd)
    choir = norm(choir) * np.clip(th / 0.35, 0, 1) * np.exp(-th / 0.9)
    place(out, imp * 1.0 + norm(g) * 0.4 + choir * 0.22, hit_t, 1.0)
    x = reverb(out, rng, rt=2.0, wet=0.35, tone=3000)
    return finish(x, fade_in=0.01, fade_out=0.5, max_dur=3.1)


@sfx("ult_end", 310, variants=1, volume=1.0, cooldown=500, max_dur=2.8, category="ult")
def ult_end(v, rng):
    dur = 2.4
    out = np.zeros(n_samples(dur))
    # lấy đà: gió hút vào tăng dần
    pre = 0.2
    pt = tvec(pre)
    intake = svf(noise(pre, rng), contour(pre, [(0, 700), (1, 6500)]), 2.0) * (pt / pre) ** 2
    place(out, intake, 0.0, 0.6)
    # nhát chém toàn màn: tiếng vút rất rộng của cả hai lưỡi
    place(out, blade_swish(rng, 0.38, 500, 7000, 1400, q=1.6, peak=0.3, edge=0.5, low=0.4), pre - 0.05, 1.0)
    place(out, blade_swish(rng, 0.34, 650, 8200, 1800, q=1.9, peak=0.28, edge=0.5, low=0.2), pre - 0.02, 0.8)
    # va chạm và tiếng 'shing' ngân dài
    st = pre + 0.08
    d = dur - st
    imp = boom(d, 120, 36, 0.35, 28) * 1.4
    imp += hp(noise(d, rng), 2000, order=3) * env_ad(d, 0.0005, 0.02) * 0.6
    imp += svf(noise(d, rng), contour(d, [(0, 9000), (0.08, 2500), (1, 200)]), 0.8, "low") * env_ad(d, 0.002, 0.22)
    imp += blood_splat(rng, d, 300, 2000, 0.15) * 0.8
    imp = saturate(norm(imp), 2.8)
    shing = partials(d, 1650, [1.0, 1.47, 2.09, 2.56, 3.39], [1, 0.8, 0.6, 0.45, 0.3], [0.9, 0.7, 0.5, 0.35, 0.25],
                     rng, detune=0.002, attack=0.003)
    shing += partials(d, 1650 * 1.006, [1.0, 2.09], [0.6, 0.3], [0.8, 0.5], rng)
    g = gong(d, rng, base=70.0, drop=0.95, decay=1.8)
    place(out, imp + norm(shing) * 0.3 + norm(g) * 0.35, st, 1.0)
    x = reverb(out, rng, rt=1.6, wet=0.32, tone=4500)
    return finish(x, fade_in=0.004, fade_out=0.45, max_dur=2.7)


# Đánh dấu và kết liễu

MARK_NOTES = (1245.0, 1175.0, 1319.0)


@sfx("mark_apply", 400, volume=0.6, cooldown=60, max_dur=0.9, category="skill")
def mark_apply(v, rng):
    dur = 0.55
    f = MARK_NOTES[v]
    ratio = pick(v, 1.41, 1.37, 1.46)
    out = np.zeros(n_samples(dur))
    # chuông tối: tỉ số FM bất điều hoà, thêm một nốt thấp hơn nửa cung cho nghịch tai
    out += fm_bell(f, dur, rng, index=2.2, ratio=ratio, decay=0.22)
    out += fm_bell(f * 0.944, dur, rng, index=1.4, ratio=ratio, decay=0.18) * 0.45
    pulse = sine_sweep(dur, contour(dur, [(0, 140), (1, 85)])) * env_ad(dur, 0.002, 0.07) * 0.6
    tick = hp(noise(dur, rng), 5000) * env_ad(dur, 0.0004, 0.004) * 0.4
    shimmer = svf(noise(dur, rng), f * 4, 8.0) * env_ad(dur, 0.01, 0.12) * 0.3
    x = norm(out) * 0.8 + pulse + tick + shimmer
    x = reverb(x, rng, rt=0.5, wet=0.25, tone=7000)
    return finish(x, fade_in=0.0008, fade_out=0.08)


@sfx("mark_execute", 410, volume=0.9, cooldown=70, max_dur=1.1, category="skill")
def mark_execute(v, rng):
    dur = 0.9
    f = MARK_NOTES[v]
    out = np.zeros(n_samples(dur))
    shing = svf(noise(dur, rng), contour(dur, [(0, 5000), (0.08, 9000), (1, 6000)]), 5.0) * env_ad(dur, 0.002, 0.04)
    imp = boom(dur, 150, 46, 0.15) * 1.3 + bp(noise(dur, rng), 150, 500) * env_ad(dur, 0.002, 0.06)
    imp += hp(noise(dur, rng), 2500, order=3) * env_ad(dur, 0.0005, 0.015) * 0.7
    imp += blood_splat(rng, dur, 280, 1500, 0.12) * 0.9
    place(out, saturate(norm(imp), 2.4) + shing * 0.5, 0.0, 1.0)
    # dấu ấn vỡ: cùng cao độ với mark_apply, nhưng gõ mạnh rồi vụn thành mảnh rơi
    crack_bell = fm_bell(f, dur, rng, index=4.0, ratio=1.41, decay=0.12)
    place(out, crack_bell, 0.01, 0.35)
    shards = np.zeros(n_samples(dur))
    for i in range(16):
        st = 0.02 + 0.45 * rng.uniform(0, 1) ** 1.6
        pf = f * rng.choice([1.5, 2.0, 2.38, 3.0, 3.56]) * rng.uniform(0.98, 1.02)
        p = partials(0.15, pf, [1.0, 1.47 + rng.uniform(0, 0.3)], [1, 0.4], [rng.uniform(0.02, 0.06), 0.02], rng, attack=0.0005)
        place(shards, p, st, rng.uniform(0.3, 1.0) * np.exp(-st / 0.25))
    out += norm(shards) * 0.3
    # nốt trầm rơi xuống: lời kết
    out += sine_sweep(dur, contour(dur, [(0, 220), (1, 110)])) * env_ad(dur, 0.01, 0.2) * 0.2
    x = reverb(out, rng, rt=0.75, wet=0.26, tone=6500)
    return finish(x, fade_in=0.0006, fade_out=0.1)


# Quái

@sfx("enemy_hurt", 500, volume=0.55, cooldown=70, max_dur=0.4, category="enemy")
def enemy_hurt(v, rng):
    dur = pick(v, 0.26, 0.23, 0.29)
    t = tvec(dur)
    f0, f1, f2 = pick(v, ([(0, 150), (0.3, 125), (1, 95)], [(0, 600), (1, 450)], [(0, 1050), (1, 900)]),
                      ([(0, 190), (0.3, 160), (1, 120)], [(0, 700), (1, 520)], [(0, 1250), (1, 1050)]),
                      ([(0, 120), (0.3, 100), (1, 78)], [(0, 520), (1, 400)], [(0, 900), (1, 760)]))
    voiced, _ = roar_voice(dur, rng, f0, [f1, f2], growl_rate=(45, 35), breath=0.35, sub=0.3)
    voiced *= np.clip((t - 0.008) / 0.02, 0, 1) * np.exp(-np.maximum(t - 0.04, 0) / 0.07)
    knock = lp(noise(dur, rng), 700) * env_ad(dur, 0.001, 0.02)
    x = norm(voiced) * 0.9 + knock * 0.5
    x = saturate(norm(x), 2.0)
    x = reverb(x, rng, rt=0.2, wet=0.1, tone=4000)
    return finish(x, fade_in=0.001, fade_out=0.04)


@sfx("enemy_die", 510, volume=0.65, cooldown=60, max_dur=1.2, category="enemy")
def enemy_die(v, rng):
    dur = 1.0
    # mỗi biến thể một kiểu chết: rên trầm và đổ nặng, kêu thét cao và gãy xương, tan thành khói
    gd, f_start, fall_t, fall_p, fm1, fm2, hiss_g = pick(
        v,
        (0.55, 140, 0.3, 1.0, [(0, 650), (1, 380)], [(0, 1100), (1, 750)], 0.25),
        (0.4, 230, 0.22, 1.2, [(0, 850), (1, 560)], [(0, 1700), (1, 1250)], 0.15),
        (0.6, 105, 0.38, 0.8, [(0, 480), (1, 300)], [(0, 850), (1, 600)], 0.6))
    out = np.zeros(n_samples(dur))
    # rên tắt dần: cao độ rơi, formant khép lại
    voiced, _ = roar_voice(gd, rng, [(0, f_start), (0.4, f_start * 0.75), (1, f_start * 0.4)],
                           [fm1, fm2], growl_rate=(32, 18), breath=0.45, sub=0.4)
    if v == 1:
        # tiếng gãy giòn
        crk = grains(0.12, rng, 14, 0.0, 0.06, 1500, 5000, glen=(0.002, 0.006), decay_tau=0.05, gain=1.0)
        place(out, crk, 0.02, 0.5)
    vt = tvec(gd)
    voiced = norm(voiced) * np.clip(vt / 0.02, 0, 1) * np.exp(-vt / (gd * 0.4))
    place(out, voiced, 0.0, 0.8)
    # thân đổ xuống đất
    fd = dur - fall_t
    fall = boom(fd, 110 * fall_p, 48 * fall_p, 0.09) + lp(noise(fd, rng), 400) * env_ad(fd, 0.002, 0.04) * 0.8
    fall += grains(fd, rng, 10, 0.005, 0.15, 600, 2500, glen=(0.004, 0.012), decay_tau=0.1, gain=0.3)
    place(out, saturate(norm(fall), 1.8), fall_t, 0.8)
    # bóng tối tan ra: tiếng xì hạ dần
    hs = 0.1
    hd = dur - hs
    hiss = svf(noise(hd, rng), contour(hd, [(0, 3500), (1, 300)]), 1.0) * env_ad(hd, 0.08, 0.25 + 0.2 * (v == 2))
    place(out, hiss, hs, hiss_g)
    x = reverb(out, rng, rt=0.5, wet=0.22, tone=3500)
    return finish(x, fade_in=0.002, fade_out=0.1, max_dur=1.15)


@sfx("enemy_roar", 520, volume=0.75, cooldown=1500, max_dur=1.5, category="enemy")
def enemy_roar(v, rng):
    dur, f0, fm, growl, br = pick(
        v,
        (1.0, [(0, 72), (0.22, 108), (0.6, 96), (1, 62)],
         [[(0, 420), (0.25, 700), (0.7, 600), (1, 420)], [(0, 850), (0.25, 1150), (0.7, 1000), (1, 800)],
          [(0, 2200), (0.3, 2500), (1, 2100)]], (34, 26), 0.5),
        (0.85, [(0, 110), (0.18, 165), (0.6, 140), (1, 95)],
         [[(0, 520), (0.25, 820), (0.7, 720), (1, 500)], [(0, 1100), (0.25, 1500), (0.7, 1300), (1, 1000)],
          [(0, 2600), (0.3, 3000), (1, 2500)]], (42, 30), 0.6),
        (1.2, [(0, 55), (0.25, 82), (0.6, 74), (1, 46)],
         [[(0, 380), (0.25, 600), (0.7, 520), (1, 360)], [(0, 760), (0.25, 980), (0.7, 880), (1, 700)],
          [(0, 1900), (0.3, 2200), (1, 1850)]], (28, 20), 0.5))
    t = tvec(dur)
    voiced, src = roar_voice(dur, rng, f0, fm, growl_rate=growl, breath=br, sub=0.5)
    chest = bp(src, 130, 420) * 0.6
    rumble = lp(noise(dur, rng), 120, order=3) * 0.5
    e = env_ad(dur, 0.07, dur * 0.55) * np.clip((dur - t) / 0.3, 0, 1)
    x = saturate(norm((voiced + chest + rumble) * e), 2.6)
    x = reverb(x, rng, rt=0.9, wet=0.3, tone=3800)
    return finish(x, fade_in=0.008, fade_out=0.12, max_dur=1.45)


@sfx("enemy_shoot", 530, volume=0.55, cooldown=70, max_dur=0.5, category="enemy")
def enemy_shoot(v, rng):
    dur = 0.36
    t = tvec(dur)
    f_hi, f_lo, ratio = pick(v, (950, 260, 1.5), (1250, 330, 1.41), (760, 210, 2.0))
    # đạn máu tối: tiếng FM rơi cao độ, chỉ số điều biến giảm dần
    f = contour(dur, [(0, f_hi), (0.4, f_lo * 1.3), (1, f_lo)])
    zap = fm_tone(dur, f, ratio, 3.0 * np.exp(-t / 0.06)) * env_ad(dur, 0.002, 0.08)
    whoosh = svf(noise(dur, rng), contour(dur, [(0, 3200), (1, 900)]), 2.0) * env_ad(dur, 0.006, 0.09)
    kick = boom(dur, 210, 90, 0.03)
    hiss = hp(noise(dur, rng), 4000) * env_ad(dur, 0.001, 0.02) * 0.3
    x = zap * 0.6 + whoosh * 0.8 + kick * 0.7 + hiss
    x = saturate(norm(x), 1.6)
    x = reverb(x, rng, rt=0.3, wet=0.15, tone=5000)
    return finish(x, fade_in=0.0008, fade_out=0.04)


@sfx("telegraph_warn", 540, variants=1, volume=0.7, cooldown=250, max_dur=1.0, category="enemy")
def telegraph_warn(v, rng):
    dur = 0.72
    t = tvec(dur)
    # hai tông cách nhau một quãng ba cung (tritone), dâng cao nhẹ và rung nhanh: dễ nghe ra giữa trận
    bend = contour(dur, [(0, 1.0), (1, 1.12)])
    a = fm_tone(dur, 620 * bend, 2.0, 1.2)
    b = fm_tone(dur, 877 * bend, 2.0, 1.0)
    trem = 0.65 + 0.35 * np.sin(2 * np.pi * contour(dur, [(0, 12), (1, 20)]) * t)
    swell = np.clip(t / 0.5, 0, 1) ** 1.6 * np.clip((dur - t) / 0.08, 0, 1)
    tones = (a + b * 0.8) * trem * swell
    air = svf(noise(dur, rng), contour(dur, [(0, 1200), (1, 4500)]), 3.0) * swell * 0.4
    out = norm(tones) * 0.7 + air
    # gõ ngắn ở đầu để báo ngay lập tức
    place(out, fm_bell(1760, 0.25, rng, index=1.5, ratio=1.41, decay=0.06), 0.0, 0.45)
    x = reverb(out, rng, rt=0.3, wet=0.15, tone=6000)
    return finish(x, fade_in=0.001, fade_out=0.05)


# Người chơi

@sfx("player_hurt", 600, volume=0.75, cooldown=150, max_dur=0.45, category="player")
def player_hurt(v, rng):
    dur = 0.32
    t = tvec(dur)
    th, f0, f1 = pick(v, (150, [(0, 175), (0.4, 135), (1, 108)], [(0, 650), (1, 480)]),
                      (165, [(0, 195), (0.4, 150), (1, 120)], [(0, 700), (1, 520)]),
                      (135, [(0, 160), (0.4, 122), (1, 98)], [(0, 600), (1, 450)]))
    thud = sine_sweep(dur, contour(dur, [(0, th), (0.3, th * 0.5), (1, th * 0.46)])) * env_ad(dur, 0.002, 0.06)
    knock = lp(noise(dur, rng), 600) * env_ad(dur, 0.001, 0.03)
    src = harmonic_source(contour(dur, f0), max_freq=4000, tilt=1.0) * 0.6 + noise(dur, rng) * 0.5
    grunt = formant(src, [contour(dur, f1), contour(dur, [(0, 1150), (1, 950)])], [4.0, 5.0], [1.0, 0.6])
    grunt *= np.clip((t - 0.015) / 0.03, 0, 1) * np.exp(-np.maximum(t - 0.045, 0) / 0.07)
    sting = hp(noise(dur, rng), 3000) * env_ad(dur, 0.0005, 0.01) * 0.2
    x = thud * 0.8 + knock * 0.6 + norm(grunt) * 0.8 + sting
    x = lp(saturate(norm(x), 1.8), 8000)
    x = reverb(x, rng, rt=0.2, wet=0.1, tone=4000)
    return finish(x, fade_in=0.001, fade_out=0.04, max_dur=dur)


@sfx("player_die", 610, volume=0.9, cooldown=1000, max_dur=2.5, category="player")
def player_die(v, rng):
    dur = 2.0
    hb1, hb2, drone_f, gong_f = pick(v, (0.55, 0.8, 110, 65), (0.5, 0.72, 98, 58), (0.62, 0.9, 123, 73))
    out = np.zeros(n_samples(dur))
    # cú trúng cuối
    hd = 0.6
    hit = boom(hd, 140, 50, 0.12) * 1.2 + hp(noise(hd, rng), 2500, order=3) * env_ad(hd, 0.0005, 0.02) * 0.6
    hit += blood_splat(rng, hd, 300, 1500, 0.08)
    place(out, saturate(norm(hit), 2.2), 0.0, 1.0)
    # tiếng ngân tối rơi dần, như ánh trăng tắt
    d = dur - 0.05
    t = tvec(d)
    f0 = contour(d, [(0, drone_f), (1, drone_f * 0.42)])
    drone = 0.0
    for det in (-0.006, 0.0, 0.005):
        drone = drone + harmonic_source(f0 * (1 + det), max_freq=3000, tilt=1.2)
    drone = svf(drone, contour(d, [(0, 2500), (1, 300)]), 0.8, "low")
    drone = norm(drone) * np.clip(t / 0.2, 0, 1) * np.exp(-t / 0.7)
    place(out, drone, 0.05, 0.4)
    place(out, norm(gong(d, rng, base=gong_f, drop=0.93, decay=1.6)), 0.05, 0.3)
    # nhịp tim cuối cùng, yếu dần
    place(out, heartbeat(rng, 0.3, 1.0), hb1, 0.55)
    place(out, heartbeat(rng, 0.3, 0.9), hb2, 0.35)
    x = reverb(out, rng, rt=1.4, wet=0.3, tone=3000)
    return finish(x, fade_in=0.001, fade_out=0.4, max_dur=2.4)


# Vật phẩm, giao diện, môi trường

@sfx("pickup", 700, volume=0.5, cooldown=40, max_dur=0.6, category="ui")
def pickup(v, rng):
    dur = 0.36
    n1, n2 = pick(v, (880.0, 1046.5), (659.3, 880.0), (987.8, 1318.5))
    out = np.zeros(n_samples(dur))
    place(out, fm_bell(n1, 0.14, rng, index=1.4, ratio=2.0, decay=0.04), 0.0, 0.7)
    place(out, fm_bell(n2, dur - 0.055, rng, index=1.6, ratio=2.0, decay=0.09), 0.055, 1.0)
    place(out, hp(noise(0.01, rng), 4000) * env_ad(0.01, 0.0005, 0.002), 0.0, 0.3)
    x = reverb(out, rng, rt=0.3, wet=0.18, tone=7500)
    return finish(x, fade_in=0.0008, fade_out=0.05)


@sfx("ui_click", 710, volume=0.45, cooldown=30, max_dur=0.15, category="ui")
def ui_click(v, rng):
    f, d = pick(v, (1700, 0.012), (1950, 0.01), (1500, 0.014))
    x = wood_tick(rng, 0.07, f, d)
    return finish(x, fade_in=0.0003, fade_out=0.015)


@sfx("ui_confirm", 720, volume=0.5, cooldown=60, max_dur=0.55, category="ui")
def ui_confirm(v, rng):
    dur = 0.34
    a, b = pick(v, (784.0, 1174.7), (880.0, 1318.5), (698.5, 1046.5))
    out = np.zeros(n_samples(dur))
    place(out, wood_tick(rng, 0.06, 1800, 0.01), 0.0, 0.5)
    place(out, fm_bell(a, 0.3, rng, index=1.3, ratio=2.0, decay=0.06), 0.005, 0.6)
    place(out, fm_bell(b, dur - 0.06, rng, index=1.5, ratio=2.0, decay=0.1), 0.06, 0.8)
    x = reverb(out, rng, rt=0.3, wet=0.16, tone=8000)
    return finish(x, fade_in=0.0005, fade_out=0.05)


@sfx("ui_back", 730, volume=0.45, cooldown=60, max_dur=0.4, category="ui")
def ui_back(v, rng):
    dur = 0.28
    a, b = pick(v, (1046.5, 698.5), (987.8, 659.3), (880.0, 587.3))
    out = np.zeros(n_samples(dur))
    place(out, wood_tick(rng, 0.06, 1400, 0.012), 0.0, 0.5)
    place(out, fm_bell(a, 0.2, rng, index=1.0, ratio=2.0, decay=0.045), 0.0, 0.5)
    place(out, fm_bell(b, dur - 0.05, rng, index=1.0, ratio=2.0, decay=0.07), 0.05, 0.6)
    x = lp(out, 5000)
    x = reverb(x, rng, rt=0.25, wet=0.14, tone=6000)
    return finish(x, fade_in=0.0005, fade_out=0.05)


@sfx("door_open", 740, volume=0.7, cooldown=300, max_dur=1.6, category="world")
def door_open(v, rng):
    dur = 1.25
    out = np.zeros(n_samples(dur))
    if v == 0:
        # cửa gỗ cũ: bản lề kẽo kẹt rồi đập vào tường
        cd = 0.55
        f0 = np.maximum(contour(cd, [(0, 36), (0.5, 52), (1, 42)]) * (1 + 0.3 * jitter_curve(cd, rng, 60)), 18)
        creak = formant(harmonic_source(f0, max_freq=4000, tilt=0.7), [700, 1500, 2600], [6, 7, 8], [1, 0.6, 0.3])
        place(out, norm(creak) * env_hump(cd, 0.4, 1.0), 0.0, 0.5)
        end_t = 0.6
    elif v == 1:
        # cửa đá: tiếng nghiến trầm, rung lổn nhổn
        gd = 0.85
        grind = svf(noise(gd, rng), contour(gd, [(0, 180), (0.5, 320), (1, 220)]), 1.2)
        grind *= (0.55 + 0.45 * jitter_curve(gd, rng, 14)) * env_hump(gd, 0.4, 0.8)
        grit = grains(gd, rng, 50, 0.0, gd, 800, 3500, glen=(0.003, 0.01), decay_tau=10.0, gain=0.25)
        place(out, saturate(norm(grind), 1.5) + grit, 0.0, 0.8)
        end_t = 0.8
    else:
        # cổng sắt: xích kéo rồi chốt kim loại
        place(out, chain_rattle(0.7, rng, 26, 0.0, 0.55, 0.6), 0.0, 1.0)
        sq = 0.5
        f0 = contour(sq, [(0, 300), (0.5, 420), (1, 340)]) * (1 + 0.05 * jitter_curve(sq, rng, 40))
        squeal = formant(harmonic_source(f0, max_freq=6000, tilt=0.9), [1200, 2400], [8, 10], [1, 0.5])
        place(out, norm(squeal) * env_hump(sq, 0.5, 1.2), 0.1, 0.25)
        end_t = 0.65
    # gió lùa qua khe cửa
    wd = 0.55
    wh = svf(noise(wd, rng), contour(wd, [(0, 300), (0.5, 1300), (1, 400)]), 1.2) * env_hump(wd, 0.5, 1.3)
    place(out, wh, 0.2, 0.45)
    td = dur - end_t
    th = boom(td, 120, 60, 0.08) + lp(noise(td, rng), 800) * env_ad(td, 0.001, 0.03)
    if v == 2:
        th += partials(td, 900, [1.0, 1.62, 2.41], [1, 0.6, 0.3], [0.15, 0.1, 0.06], rng, attack=0.0005) * 0.5
    place(out, th, end_t, 0.9)
    x = reverb(out, rng, rt=0.6, wet=0.22, tone=4000)
    return finish(x, fade_in=0.002, fade_out=0.1, max_dur=1.5)


@sfx("reward_pick", 750, volume=0.7, cooldown=300, max_dur=1.4, category="ui")
def reward_pick(v, rng):
    dur = 1.1
    notes = pick(v, (440.0, 523.3, 659.3, 880.0, 987.8), (392.0, 466.2, 587.3, 784.0, 932.3), (493.9, 587.3, 740.0, 987.8, 1108.7))
    t = tvec(dur)
    out = np.zeros_like(t)
    for i, f in enumerate(notes):
        st = i * 0.06
        place(out, fm_bell(f, dur - st, rng, index=1.2, ratio=2.0, decay=0.3 + 0.03 * i), st, 0.5 + 0.08 * i)
    low = boom(dur, 110, 55, 0.18) * 0.7
    air = svf(noise(dur, rng), contour(dur, [(0, 2000), (1, 7000)]), 3.0) * env_hump(dur, 0.3, 1.0) * 0.2
    g = norm(gong(dur, rng, base=notes[0] / 4, drop=0.98, decay=1.0)) * 0.2
    x = norm(out) + low + air + g
    x = reverb(x, rng, rt=0.9, wet=0.3, tone=7000)
    return finish(x, fade_in=0.002, fade_out=0.15, max_dur=1.35)


@sfx("combo_tier_up", 800, volume=0.7, cooldown=200, max_dur=1.3, category="ui", pick="index")
def combo_tier_up(v, rng):
    """Ba biến thể là ba mốc combo tăng dần (pick = index): dài hơn, trầm hơn, nhiều lớp hơn."""
    tier = v + 1
    dur = {1: 0.5, 2: 0.7, 3: 0.95}[tier]
    t = tvec(dur)
    out = np.zeros_like(t)
    pre = 0.12 + 0.03 * tier
    pt = tvec(pre)
    swell = svf(noise(pre, rng), contour(pre, [(0, 500), (1, 3500 + 800 * tier)]), 2.5) * (pt / pre) ** 2.2
    f0 = contour(pre, [(0, 90), (1, 140 + 30 * tier)])
    hum = norm(harmonic_source(f0, max_freq=2500, tilt=1.4)) * (pt / pre) ** 1.5
    place(out, swell * 0.6 + hum * 0.4, 0.0, 1.0)
    d = dur - pre
    bm = boom(d, 130 - 15 * tier, 55 - 5 * tier, 0.08 + 0.05 * tier, 40)
    punch = bp(noise(d, rng), 170, 600) * env_ad(d, 0.002, 0.05 + 0.01 * tier)
    blast = svf(noise(d, rng), contour(d, [(0, 7000), (0.25, 2000), (1, 500)]), 0.9, "low") * env_ad(d, 0.002, 0.06 + 0.04 * tier)
    burst = saturate(norm(bm * 1.2 + punch + blast * 0.8), 1.6 + 0.5 * tier)
    # ánh kim loại: mốc càng cao càng nhiều partial, ngân dài hơn; dùng quãng thứ cho màu tối
    ring = partials(d, 1000 + 150 * tier, [1.0, 1.2, 1.5, 2.0, 2.4][: 2 + tier], [1, 0.7, 0.5, 0.35, 0.25][: 2 + tier],
                    [0.12 * tier, 0.1 * tier, 0.07 * tier, 0.05 * tier, 0.04 * tier][: 2 + tier], rng, attack=0.001)
    shimmer = svf(noise(d, rng), contour(d, [(0, 6000), (1, 9000)]), 5.0) * env_ad(d, 0.01, 0.06 * tier)
    layer = burst + norm(ring) * (0.15 + 0.1 * tier) + shimmer * 0.12 * tier
    if tier >= 3:
        g = partials(d, 73.4, [1.0, 2.0, 2.52, 3.01], [1, 0.6, 0.4, 0.3], [0.5, 0.35, 0.25, 0.2], rng) * 0.35
        chord = sum(sine_sweep(d, f) * env_ad(d, 0.02, 0.3) for f in (146.8, 174.6, 220.0)) * 0.12
        layer = layer + g + chord
    place(out, layer, pre, 1.0)
    x = reverb(out, rng, rt=0.4 + 0.25 * tier, wet=0.2 + 0.03 * tier, tone=5000)
    return finish(x, fade_in=0.004, fade_out=0.06 + 0.04 * tier, max_dur=dur + 0.3)


# Phase 4: kết thúc lượt, boss, phòng, giao diện trại

@sfx("run_victory", 900, variants=1, volume=0.8, cooldown=2000, max_dur=3.2, category="ui")
def run_victory(v, rng):
    dur = 2.8
    out = np.zeros(n_samples(dur))
    # chiêng mở màn, rồi chuỗi chuông ngũ cung đi lên, dừng ở quãng năm sáng
    place(out, norm(gong(dur, rng, base=98.0, drop=0.985, decay=2.2)), 0.0, 0.55)
    place(out, boom(1.2, 140, 55, 0.3), 0.0, 0.8)
    notes = (392.0, 440.0, 523.3, 587.3, 784.0)
    for i, f in enumerate(notes):
        st = 0.18 + i * 0.11
        place(out, fm_bell(f, dur - st, rng, index=1.4, ratio=2.0, decay=0.45 + 0.08 * i), st, 0.45 + 0.07 * i)
    # hợp âm ngân dài ở cuối, có phách nhẹ
    ch_t = 0.18 + 5 * 0.11
    cd = dur - ch_t
    th = tvec(cd)
    chord = 0.0
    for f in (196.0, 293.7, 392.0):
        for det in (-0.003, 0.003):
            chord = chord + sine_sweep(cd, f * (1 + det))
    chord = chord * np.clip(th / 0.15, 0, 1) * np.exp(-th / 0.9)
    place(out, norm(chord) * 0.3, ch_t, 1.0)
    air = svf(noise(dur, rng), contour(dur, [(0, 1500), (0.4, 6000), (1, 3000)]), 3.0) * env_hump(dur, 0.3, 1.2) * 0.12
    out += air
    x = reverb(out, rng, rt=1.4, wet=0.3, tone=6500)
    return finish(x, fade_in=0.002, fade_out=0.5, max_dur=3.1)


@sfx("run_defeat", 910, variants=1, volume=0.8, cooldown=2000, max_dur=3.4, category="ui")
def run_defeat(v, rng):
    dur = 3.0
    out = np.zeros(n_samples(dur))
    # chiêng trầm, ba nốt rơi xuống quãng thứ, nền tối hạ dần như lửa tàn
    place(out, norm(gong(dur, rng, base=122.0, drop=0.93, decay=2.4)), 0.0, 0.5)
    place(out, boom(1.5, 110, 40, 0.45), 0.0, 0.6)
    for i, f in enumerate((698.5, 622.3, 466.2)):
        st = 0.25 + i * 0.32
        place(out, fm_bell(f, dur - st, rng, index=1.1, ratio=1.41, decay=0.55), st, 0.5 - 0.06 * i)
    d = dur - 0.1
    t = tvec(d)
    f0 = contour(d, [(0, 98.0), (1, 73.4)])
    drone = 0.0
    for det in (-0.006, 0.0, 0.005):
        drone = drone + harmonic_source(f0 * (1 + det), max_freq=2500, tilt=1.3)
    drone = svf(drone, contour(d, [(0, 1800), (1, 250)]), 0.8, "low")
    drone = norm(drone) * np.clip(t / 0.4, 0, 1) * np.exp(-t / 1.1)
    place(out, drone, 0.1, 0.35)
    x = reverb(out, rng, rt=1.6, wet=0.32, tone=3000)
    return finish(x, fade_in=0.002, fade_out=0.6, max_dur=3.3)


@sfx("boss_phase", 920, variants=2, volume=0.95, cooldown=1500, max_dur=2.4, category="enemy")
def boss_phase(v, rng):
    dur, f0, fm, gong_f = pick(
        v,
        (1.7, [(0, 48), (0.2, 74), (0.6, 66), (1, 40)],
         [[(0, 340), (0.25, 560), (0.7, 500), (1, 330)], [(0, 700), (0.25, 950), (0.7, 860), (1, 650)],
          [(0, 1800), (0.3, 2100), (1, 1700)]], 55.0),
        (1.5, [(0, 62), (0.18, 96), (0.6, 84), (1, 52)],
         [[(0, 420), (0.25, 680), (0.7, 600), (1, 400)], [(0, 850), (0.25, 1200), (0.7, 1050), (1, 780)],
          [(0, 2200), (0.3, 2600), (1, 2100)]], 73.0))
    t = tvec(dur)
    voiced, src = roar_voice(dur, rng, f0, fm, growl_rate=(26, 18), breath=0.5, sub=0.6)
    chest = bp(src, 110, 380) * 0.7
    rumble = lp(noise(dur, rng), 110, order=3) * 0.7
    e = env_ad(dur, 0.12, dur * 0.6) * np.clip((dur - t) / 0.35, 0, 1)
    roar = saturate(norm((voiced + chest + rumble) * e), 2.8)
    # cú dậm đất mở đầu và chiêng nứt: boss đổi dạng
    hit = boom(dur, 120, 38, 0.35, 30) * 1.2 + hp(noise(dur, rng), 2200, order=3) * env_ad(dur, 0.0005, 0.02) * 0.4
    out = roar * 0.85 + saturate(norm(hit), 2.0) * 0.6 + norm(gong(dur, rng, base=gong_f, drop=0.92, decay=1.4)) * 0.25
    out += grains(dur, rng, 30, 0.02, 0.6, 700, 3000, glen=(0.004, 0.012), decay_tau=0.3, gain=0.25)
    x = reverb(out, rng, rt=1.1, wet=0.3, tone=3500)
    return finish(x, fade_in=0.004, fade_out=0.2, max_dur=2.3)


@sfx("room_clear", 930, variants=2, volume=0.6, cooldown=800, max_dur=1.8, category="ui")
def room_clear(v, rng):
    dur = 1.4
    a, b, c = pick(v, (523.3, 659.3, 784.0), (466.2, 587.3, 698.5))
    out = np.zeros(n_samples(dur))
    # tiếng thở ra của sân: gió lặng xuống, ba nốt chuông nhẹ, một nốt trầm khép lại
    place(out, svf(noise(0.6, rng), contour(0.6, [(0, 3000), (1, 600)]), 1.5) * env_ad(0.6, 0.02, 0.2), 0.0, 0.25)
    for i, f in enumerate((a, b, c)):
        place(out, fm_bell(f, dur - 0.07 * i, rng, index=1.2, ratio=2.0, decay=0.35), 0.03 + 0.07 * i, 0.6 + 0.1 * i)
    place(out, boom(0.8, 120, 62, 0.2), 0.0, 0.55)
    x = reverb(out, rng, rt=0.9, wet=0.28, tone=6500)
    return finish(x, fade_in=0.002, fade_out=0.2, max_dur=1.75)


def chest_body(rng, dur, creak_f, lock_f):
    """Rương gỗ: chốt kim loại bật, nắp kẽo kẹt mở, gỗ chạm."""
    out = np.zeros(n_samples(dur))
    latch = partials(0.12, lock_f, [1.0, 1.43, 2.31], [1, 0.6, 0.3], [0.03, 0.02, 0.012], rng, attack=0.0003)
    latch += hp(noise(0.12, rng), 3000) * env_ad(0.12, 0.0003, 0.003) * 0.6
    place(out, latch, 0.0, 0.8)
    cd = 0.35
    f0 = np.maximum(contour(cd, [(0, creak_f), (0.5, creak_f * 1.4), (1, creak_f * 1.1)]) * (1 + 0.25 * jitter_curve(cd, rng, 50)), 18)
    creak = formant(harmonic_source(f0, max_freq=4000, tilt=0.7), [800, 1600, 2700], [6, 7, 8], [1, 0.6, 0.3])
    place(out, norm(creak) * env_hump(cd, 0.45, 1.1), 0.06, 0.35)
    place(out, wood_tick(rng, 0.12, 420, 0.03) + boom(0.12, 180, 90, 0.03) * 0.6, 0.42, 0.6)
    return out


@sfx("chest_open", 940, variants=2, volume=0.85, cooldown=300, max_dur=1.6, category="ui")
def chest_open(v, rng):
    dur = 1.3
    creak_f, lock_f, coin_n = pick(v, (40, 2600, 9), (48, 2300, 12))
    out = chest_body(rng, dur, creak_f, lock_f)
    # đồ bên trong lấp lánh nhẹ
    place(out, grains(0.7, rng, coin_n, 0.0, 0.4, 3500, 8000, glen=(0.01, 0.03), decay_tau=0.4, gain=0.35), 0.45, 1.0)
    place(out, fm_bell(pick(v, 1046.5, 1174.7), 0.7, rng, index=1.2, ratio=2.0, decay=0.2), 0.48, 0.35)
    x = reverb(out, rng, rt=0.6, wet=0.2, tone=6000)
    return finish(x, fade_in=0.0005, fade_out=0.15, max_dur=1.55)


@sfx("chest_rare", 950, variants=1, volume=0.8, cooldown=500, max_dur=2.8, category="ui")
def chest_rare(v, rng):
    dur = 2.4
    out = chest_body(rng, dur, 44, 2450)
    # ánh sáng trào ra: phồng lên, chuỗi chuông đi lên, hợp xướng ngắn
    sw = 0.5
    st = tvec(sw)
    rise = svf(noise(sw, rng), contour(sw, [(0, 800), (1, 7000)]), 2.5) * (st / sw) ** 2
    place(out, rise, 0.2, 0.35)
    for i, f in enumerate((659.3, 784.0, 987.8, 1318.5, 1568.0)):
        place(out, fm_bell(f, dur - 0.6, rng, index=1.6, ratio=2.0, decay=0.5), 0.55 + i * 0.06, 0.35 + 0.05 * i)
    cd = dur - 0.6
    ct = tvec(cd)
    choir = 0.0
    for det in (-0.006, 0.0, 0.007):
        choir = choir + harmonic_source(np.full(len(ct), 261.6 * (1 + det)) * (1 + 0.004 * np.sin(2 * np.pi * 5 * ct)),
                                        max_freq=4000, tilt=1.1)
    choir = formant(choir, [800, 1150, 2900], [5.0, 6.0, 8.0], [1.0, 0.5, 0.2])
    choir = norm(choir) * np.clip(ct / 0.2, 0, 1) * np.exp(-ct / 0.7)
    place(out, choir, 0.6, 0.22)
    place(out, grains(1.4, rng, 40, 0.0, 1.0, 4000, 10000, glen=(0.008, 0.025), decay_tau=0.6, gain=0.3), 0.55, 1.0)
    place(out, boom(1.0, 150, 60, 0.25), 0.55, 0.6)
    x = reverb(out, rng, rt=1.2, wet=0.3, tone=7500)
    return finish(x, fade_in=0.0005, fade_out=0.4, max_dur=2.75)


@sfx("memory_unlock", 960, variants=2, volume=0.65, cooldown=600, max_dur=2.6, category="ui")
def memory_unlock(v, rng):
    dur = 2.2
    base, step = pick(v, (523.3, (1.0, 1.1225, 1.335, 1.498)), (440.0, (1.0, 1.189, 1.335, 1.782)))
    out = np.zeros(n_samples(dur))
    # ký ức hiện về: chuông thủy tinh rời rạc, vang xa, nền gió mỏng
    for i, r in enumerate(step):
        st = i * 0.16 + rng.uniform(0, 0.02)
        place(out, fm_bell(base * r, dur - st, rng, index=0.9, ratio=3.01, decay=0.7), st, 0.55)
        place(out, fm_bell(base * r * 2.003, dur - st, rng, index=0.5, ratio=2.0, decay=0.4), st + 0.01, 0.15)
    pad_t = tvec(dur)
    pad = svf(noise(dur, rng), contour(dur, [(0, 1200), (1, 2600)]), 8.0) * np.clip(pad_t / 0.6, 0, 1) * np.exp(-pad_t / 1.0)
    out += pad * 0.15
    out += grains(dur, rng, 25, 0.1, 1.4, 5000, 11000, glen=(0.006, 0.02), decay_tau=0.8, gain=0.12)
    x = reverb(out, rng, rt=1.8, wet=0.4, tone=7000)
    return finish(x, fade_in=0.002, fade_out=0.5, max_dur=2.55)


@sfx("page_turn", 970, variants=3, volume=0.5, cooldown=120, max_dur=0.7, category="ui")
def page_turn(v, rng):
    dur, f_lo, f_hi, pk = pick(v, (0.42, 1200, 5500, 0.55), (0.36, 1500, 6500, 0.5), (0.48, 1000, 4800, 0.6))
    t = tvec(dur)
    # giấy lật: tiếng sột soạt dải rộng có lổn nhổn, kết bằng tiếng phạch khi trang hạ xuống
    fc = contour(dur, [(0, f_lo), (pk, f_hi), (1, f_lo * 1.2)])
    rustle = svf(noise(dur, rng), fc, 0.9) * (0.5 + 0.5 * np.abs(jitter_curve(dur, rng, 120)))
    rustle *= env_hump(dur, pk, 1.3)
    crinkle = crackles(dur, rng, 14, 0.02, dur * 0.8, 0.35)
    flap = bp(noise(0.06, rng), 400, 2500) * env_ad(0.06, 0.002, 0.012)
    out = rustle * 0.8 + crinkle
    place(out, flap, dur * pk + 0.02, 0.6)
    out *= 0.85 + 0.15 * np.sin(2 * np.pi * 9 * t)
    x = reverb(out, rng, rt=0.25, wet=0.1, tone=7000)
    return finish(x, fade_in=0.004, fade_out=0.04)


# Phase 4: bẫy, đạn, khiên

@sfx("explode", 980, variants=3, volume=0.75, cooldown=90, max_dur=1.3, category="world")
def explode(v, rng):
    dur = 1.0
    b_hi, b_lo, wet_hi, hiss_g = pick(v, (150, 48, 1600, 0.5), (125, 42, 1300, 0.7), (175, 55, 1900, 0.35))
    out = np.zeros(n_samples(dur))
    # nổ ướt: thân trầm, tóe nhớt, xì khí độc sau đó
    body = boom(dur, b_hi, b_lo, 0.18) * 1.3 + bp(noise(dur, rng), 120, 500) * env_ad(dur, 0.002, 0.08)
    blast = svf(noise(dur, rng), contour(dur, [(0, 6000), (0.1, 1500), (1, 250)]), 0.8, "low") * env_ad(dur, 0.002, 0.12)
    splat = blood_splat(rng, dur, 250, wet_hi, 0.14)
    out += saturate(norm(body + blast * 0.9 + splat * 1.1), 2.4)
    out += grains(dur, rng, 22, 0.02, 0.35, 400, 2200, glen=(0.004, 0.015), decay_tau=0.2, gain=0.35)
    hd = dur - 0.08
    hiss = svf(noise(hd, rng), contour(hd, [(0, 4500), (1, 900)]), 1.2) * env_ad(hd, 0.05, 0.25)
    place(out, hiss, 0.08, hiss_g * 0.5)
    x = reverb(out, rng, rt=0.6, wet=0.22, tone=4000)
    return finish(x, fade_in=0.0008, fade_out=0.12, max_dur=1.25)


@sfx("crystal_rise", 990, variants=3, volume=0.65, cooldown=90, max_dur=1.2, category="world")
def crystal_rise(v, rng):
    dur = 0.9
    base, grind_f = pick(v, (1900, 260), (2250, 320), (1650, 220))
    out = np.zeros(n_samples(dur))
    # đá nứt dưới đất, gai tinh thể đâm lên: tiếng nghiến ngắn rồi chùm partial thủy tinh
    gd = 0.18
    grind = svf(noise(gd, rng), contour(gd, [(0, grind_f), (1, grind_f * 2.5)]), 1.4) * env_hump(gd, 0.6, 1.2)
    place(out, saturate(norm(grind), 1.6), 0.0, 0.5)
    place(out, boom(0.4, 180, 75, 0.06), 0.12, 0.7)
    for i in range(6):
        st = 0.13 + 0.025 * i + rng.uniform(0, 0.01)
        f = base * rng.choice([1.0, 1.26, 1.5, 1.89, 2.24]) * rng.uniform(0.98, 1.02)
        p = partials(dur - st, f, [1.0, 2.76, 5.4], [1, 0.45, 0.2], [rng.uniform(0.12, 0.3), 0.08, 0.04], rng, attack=0.0005)
        place(out, p, st, 0.3 * rng.uniform(0.5, 1.0))
    place(out, hp(noise(0.05, rng), 4000) * env_ad(0.05, 0.0004, 0.006), 0.13, 0.5)
    place(out, crackles(0.5, rng, 12, 0.0, 0.3, 0.3), 0.14, 1.0)
    x = reverb(out, rng, rt=0.7, wet=0.25, tone=8000)
    return finish(x, fade_in=0.001, fade_out=0.12, max_dur=1.15)


@sfx("water_column", 1000, variants=3, volume=0.7, cooldown=90, max_dur=1.5, category="world")
def water_column(v, rng):
    dur = 1.2
    f_pk, low_f, pk = pick(v, (2200, 180, 0.3), (1800, 150, 0.35), (2700, 210, 0.25))
    t = tvec(dur)
    out = np.zeros_like(t)
    # cột nước phụt lên: luồng nước ào lên, rồi đổ xuống thành tiếng tạt rải rác
    fc = contour(dur, [(0, 400), (pk, f_pk), (1, 600)])
    rush = svf(noise(dur, rng), fc, 0.8) * (0.7 + 0.3 * jitter_curve(dur, rng, 40)) * env_hump(dur, pk, 1.3)
    gush = lp(noise(dur, rng), 600, order=3) * env_hump(dur, pk * 0.8, 1.5)
    surge = sine_sweep(dur, contour(dur, [(0, low_f * 0.6), (pk, low_f), (1, low_f * 0.5)])) * env_hump(dur, pk, 1.8) * 0.4
    out += rush * 0.9 + gush * 0.6 + surge
    # giọt nước: các blip sine rơi cao độ nhanh
    for _ in range(14):
        st = rng.uniform(pk * dur, dur * 0.85)
        dd = 0.04
        f0 = rng.uniform(900, 2400)
        drop = sine_sweep(dd, contour(dd, [(0, f0), (1, f0 * 1.8)])) * env_ad(dd, 0.001, 0.01)
        place(out, drop, st, rng.uniform(0.05, 0.15))
    x = reverb(out, rng, rt=0.6, wet=0.22, tone=5000)
    return finish(x, fade_in=0.004, fade_out=0.15, max_dur=1.45)


@sfx("shield_block", 1010, variants=3, volume=0.65, cooldown=60, max_dur=0.7, category="hit")
def shield_block(v, rng):
    dur = 0.5
    base, thud_f = pick(v, (620, 210), (720, 240), (540, 185))
    # khiên gỗ bọc sắt: tiếng đập dày, ngân kim loại trầm, không có tiếng thịt
    ring = partials(dur, base, [1.0, 1.58, 2.31, 3.07], [1, 0.6, 0.35, 0.2], [0.11, 0.08, 0.05, 0.035], rng, detune=0.006, attack=0.0008)
    thud = sine_sweep(dur, contour(dur, [(0, thud_f), (0.15, thud_f * 0.5), (1, thud_f * 0.45)])) * env_ad(dur, 0.001, 0.05)
    knock = bp(noise(dur, rng), 300, 1800) * env_ad(dur, 0.0006, 0.025)
    click = hp(noise(dur, rng), 3500, order=3) * env_ad(dur, 0.0003, 0.004)
    x = norm(ring) * 0.55 + thud * 1.0 + knock * 0.9 + click * 0.4
    x = saturate(norm(x), 1.6)
    x = reverb(x, rng, rt=0.3, wet=0.14, tone=5000)
    return finish(x, fade_in=0.0005, fade_out=0.05)


@sfx("harpoon_throw", 1020, variants=3, volume=0.6, cooldown=80, max_dur=0.7, category="enemy")
def harpoon_throw(v, rng):
    dur = 0.5
    f0, f1, rope = pick(v, (500, 2600, 0.5), (580, 3000, 0.4), (440, 2300, 0.6))
    out = np.zeros(n_samples(dur))
    # lao nặng phóng đi: tiếng bật dây, vút trầm dài, dây thừng rít theo sau
    twang = sine_sweep(0.2, contour(0.2, [(0, 140), (1, 120)])) * env_ad(0.2, 0.001, 0.05)
    twang += partials(0.2, 320, [1.0, 2.0, 3.01], [1, 0.5, 0.25], [0.06, 0.04, 0.03], rng, attack=0.0008) * 0.4
    place(out, twang, 0.0, 0.8)
    place(out, blade_swish(rng, 0.38, f0, f1, f0 * 1.4, q=2.0, peak=0.35, edge=0.3, low=0.3), 0.01, 1.0)
    rd = 0.35
    hiss = svf(noise(rd, rng), contour(rd, [(0, 3500), (1, 1800)]), 6.0) * env_hump(rd, 0.3, 1.2)
    place(out, hiss, 0.06, rope * 0.5)
    x = reverb(out, rng, rt=0.25, wet=0.12, tone=6000)
    return finish(x, fade_in=0.0008, fade_out=0.04)


@sfx("knife_throw", 1030, variants=3, volume=0.55, cooldown=50, max_dur=0.5, category="enemy")
def knife_throw(v, rng):
    dur = 0.3
    f_pk, ring_f, spin = pick(v, (7000, 4600, 38), (8200, 5200, 46), (6200, 4100, 32))
    t = tvec(dur)
    # dao phi xoay: vút mỏng và cao, có nhịp xoay, chót lưỡi ngân nhẹ
    x = blade_swish(rng, dur, 2200, f_pk, 2800, q=4.0, peak=0.25, edge=0.5, low=0.0, whistle=0.06)
    x *= 0.7 + 0.3 * np.sin(2 * np.pi * spin * t)
    ring = blade_ring(rng, dur, ring_f, decay=0.04) * 0.25
    out = x + ring
    place(out, hp(noise(0.02, rng), 5000) * env_ad(0.02, 0.0002, 0.003), 0.0, 0.4)
    out = reverb(out, rng, rt=0.2, wet=0.1, tone=8000)
    return finish(out, fade_in=0.0005, fade_out=0.03)


# Juice giao diện: cut-in boss, đóng dấu qua ải, trăng, lật lá hiếm, nâng cấp (src/ui/juice, src/ui/cutIn.ts)

@sfx("cut_in", 1100, variants=2, volume=0.9, cooldown=1200, max_dur=2.4, category="ui", pick="index")
def cut_in(v, rng):
    """Biến thể 0: boss (dài, trầm, có chiêng). Biến thể 1: tinh anh (ngắn, sáng hơn).
    Cú đập rơi vào khoảng 0,45 s, khớp lúc tên quái đập xuống trong cutIn.ts."""
    boss = v == 0
    dur = 2.0 if boss else 1.3
    hit_t = 0.44 if boss else 0.4
    out = np.zeros(n_samples(dur))
    # gió hút vào: nhiễu quét lên, phồng dần tới cú đập
    rise = hit_t
    rt = tvec(rise)
    whoosh = svf(noise(rise, rng), contour(rise, [(0, 400), (1, 5200 if boss else 6500)]), 2.2) * (rt / rise) ** 2.4
    place(out, whoosh, 0.0, 0.55)
    # vạch đỏ quét: một tiếng rít mỏng ngắn ở đầu
    place(out, blade_swish(rng, 0.3, 1800, 7000, 2500, q=4.0, peak=0.3, edge=0.4, low=0.0), 0.04, 0.35)
    d = dur - hit_t
    # cú đập: trống trầm, dậm đất, lớp nhiễu nổ
    bm = boom(d, 150 if boss else 190, 46 if boss else 70, 0.32 if boss else 0.18, 32 if boss else 55)
    slap = bp(noise(d, rng), 140, 900) * env_ad(d, 0.001, 0.05)
    blast = svf(noise(d, rng), contour(d, [(0, 6000), (0.2, 1500), (1, 300)]), 0.9, "low") * env_ad(d, 0.001, 0.08)
    hit = saturate(norm(bm * 1.3 + slap * 0.8 + blast * 0.6), 2.2)
    place(out, hit, hit_t, 1.0)
    # tiếng kim loại chói (quãng nghịch) ngân sau cú đập
    sting = partials(d, 520 if boss else 760, [1.0, 1.06, 1.5, 2.12, 2.83], [1, 0.8, 0.5, 0.35, 0.2],
                     [0.6, 0.55, 0.35, 0.22, 0.15] if boss else [0.3, 0.28, 0.2, 0.12, 0.08], rng, attack=0.002)
    place(out, norm(sting), hit_t + 0.005, 0.3 if boss else 0.25)
    if boss:
        place(out, norm(gong(d, rng, base=61.7, drop=0.95, decay=1.6)), hit_t, 0.4)
        rum = lp(noise(d, rng), 90, order=3) * env_ad(d, 0.05, 0.6)
        place(out, norm(rum), hit_t, 0.35)
    x = reverb(out, rng, rt=1.0 if boss else 0.6, wet=0.26, tone=4500)
    return finish(x, fade_in=0.004, fade_out=0.3 if boss else 0.18, max_dur=dur + 0.3)


@sfx("ui_stamp", 1110, variants=1, volume=0.85, cooldown=800, max_dur=1.0, category="ui")
def ui_stamp(v, rng):
    """Con dấu đóng xuống giấy: tiếng thịch gỗ trầm, giấy bật, một nốt chuông thắng ngắn."""
    dur = 0.8
    out = np.zeros(n_samples(dur))
    place(out, boom(0.5, 170, 58, 0.12, 48), 0.0, 1.0)
    place(out, wood_tick(rng, 0.2, 260, 0.04, gain_noise=0.9), 0.0, 0.7)
    paper = bp(noise(0.12, rng), 900, 5000) * env_ad(0.12, 0.0005, 0.018)
    place(out, paper, 0.002, 0.6)
    place(out, fm_bell(783.99, 0.6, rng, index=1.4, ratio=2.0, decay=0.22), 0.03, 0.22)
    x = saturate(out, 1.4)
    x = reverb(x, rng, rt=0.5, wet=0.2, tone=5000)
    return finish(x, fade_in=0.0005, fade_out=0.12, max_dur=0.95)


@sfx("ui_star", 1120, variants=3, volume=0.6, cooldown=120, max_dur=1.2, category="ui", pick="index")
def ui_star(v, rng):
    """Ba trăng khuyết lần lượt (pick = index): mỗi trăng cao hơn một bậc ngũ cung, trăng ba sáng nhất."""
    dur = 0.9
    f = (659.26, 783.99, 987.77)[v % 3]
    out = np.zeros(n_samples(dur))
    place(out, boom(0.3, 200, 90, 0.05), 0.0, 0.45)
    place(out, hp(noise(0.03, rng), 3500) * env_ad(0.03, 0.0003, 0.004), 0.0, 0.4)
    place(out, fm_bell(f, dur, rng, index=1.6, ratio=2.0, decay=0.4 + 0.08 * v), 0.0, 0.7)
    place(out, fm_bell(f * 1.5, dur - 0.03, rng, index=0.8, ratio=2.0, decay=0.3), 0.03, 0.25 + 0.05 * v)
    place(out, grains(0.6, rng, 10 + 5 * v, 0.02, 0.4, 5000, 11000, glen=(0.006, 0.018), decay_tau=0.3, gain=0.18), 0.02, 1.0)
    x = reverb(out, rng, rt=0.8, wet=0.25, tone=8000)
    return finish(x, fade_in=0.0005, fade_out=0.2, max_dur=1.15)


@sfx("reveal_hi", 1130, variants=2, volume=0.8, cooldown=250, max_dur=2.4, category="ui", pick="index")
def reveal_hi(v, rng):
    """Lá đồ hiếm lật ra (pick = index): 0 Sử thi (tím, huyền bí), 1 Huyền thoại (vàng, rực, có chiêng)."""
    legend = v == 1
    dur = 2.0 if legend else 1.3
    out = np.zeros(n_samples(dur))
    # nạp sáng ngắn trước khi lật: nhiễu quét lên
    sw = 0.2
    st = tvec(sw)
    place(out, svf(noise(sw, rng), contour(sw, [(0, 1200), (1, 8000)]), 3.0) * (st / sw) ** 2, 0.0, 0.3)
    hit_t = 0.18
    d = dur - hit_t
    place(out, boom(min(d, 0.8), 160, 62, 0.2 if legend else 0.12), hit_t, 0.7)
    notes = (523.25, 659.26, 783.99, 1046.5, 1318.5) if legend else (440.0, 523.25, 659.26, 830.61)
    for i, f in enumerate(notes):
        s0 = hit_t + i * (0.05 if legend else 0.06)
        place(out, fm_bell(f, dur - s0, rng, index=1.5, ratio=2.0, decay=0.5 if legend else 0.35), s0, 0.32 + 0.04 * i)
    place(out, grains(d, rng, 45 if legend else 22, 0.0, 0.9 if legend else 0.6, 4500, 11000, glen=(0.006, 0.022),
                      decay_tau=0.5, gain=0.28), hit_t, 1.0)
    if legend:
        place(out, norm(gong(d, rng, base=98.0, drop=0.985, decay=1.6)), hit_t, 0.3)
        ct = tvec(d)
        chord = 0.0
        for f in (261.63, 329.63, 392.0):
            for det in (-0.004, 0.004):
                chord = chord + sine_sweep(d, f * (1 + det))
        chord = chord * np.clip(ct / 0.08, 0, 1) * np.exp(-ct / 0.7)
        place(out, norm(chord) * 0.25, hit_t, 1.0)
    x = reverb(out, rng, rt=1.2 if legend else 0.8, wet=0.3, tone=7500)
    return finish(x, fade_in=0.002, fade_out=0.35 if legend else 0.2, max_dur=dur + 0.35)


@sfx("ui_upgrade", 1140, variants=3, volume=0.55, cooldown=60, max_dur=0.6, category="ui")
def ui_upgrade(v, rng):
    """Nâng cấp một lần (giữ nút sẽ phát liên tục nên ngắn, gọn): búa gõ kim loại, tiếng ting sáng, vài hạt lấp lánh."""
    dur = 0.42
    f = pick(v, 1318.5, 1396.9, 1244.5)
    out = np.zeros(n_samples(dur))
    anvil = partials(0.25, pick(v, 1650, 1750, 1550), [1.0, 1.48, 2.37, 3.1], [1, 0.6, 0.35, 0.2], [0.05, 0.04, 0.03, 0.02], rng, attack=0.0003)
    place(out, anvil, 0.0, 0.5)
    place(out, hp(noise(0.02, rng), 3000) * env_ad(0.02, 0.0002, 0.003), 0.0, 0.4)
    place(out, fm_bell(f, dur - 0.02, rng, index=1.2, ratio=2.0, decay=0.12), 0.02, 0.6)
    place(out, grains(0.3, rng, 6, 0.02, 0.18, 6000, 11000, glen=(0.005, 0.012), decay_tau=0.15, gain=0.15), 0.02, 1.0)
    x = reverb(out, rng, rt=0.3, wet=0.14, tone=8500)
    return finish(x, fade_in=0.0004, fade_out=0.06, max_dur=0.58)


@sfx("ui_upgrade_max", 1150, variants=1, volume=0.8, cooldown=1000, max_dur=2.0, category="ui")
def ui_upgrade_max(v, rng):
    """Chạm cấp tối đa: chuỗi chuông đi lên, dậm trầm, lấp lánh dài, hợp âm trưởng ngân."""
    dur = 1.6
    out = np.zeros(n_samples(dur))
    for i, f in enumerate((783.99, 987.77, 1174.7, 1567.98)):
        place(out, fm_bell(f, dur - 0.06 * i, rng, index=1.4, ratio=2.0, decay=0.4 + 0.06 * i), 0.06 * i, 0.4 + 0.05 * i)
    place(out, boom(0.9, 150, 58, 0.25), 0.18, 0.75)
    place(out, partials(1.0, 1600, [1.0, 1.48, 2.37], [1, 0.5, 0.3], [0.3, 0.2, 0.12], rng, attack=0.0004), 0.18, 0.25)
    d = dur - 0.2
    ct = tvec(d)
    chord = 0.0
    for f in (392.0, 493.88, 587.33):
        for det in (-0.003, 0.003):
            chord = chord + sine_sweep(d, f * (1 + det))
    chord = chord * np.clip(ct / 0.1, 0, 1) * np.exp(-ct / 0.6)
    place(out, norm(chord) * 0.22, 0.2, 1.0)
    place(out, grains(d, rng, 34, 0.0, 0.9, 5000, 11000, glen=(0.006, 0.02), decay_tau=0.5, gain=0.22), 0.2, 1.0)
    x = reverb(out, rng, rt=1.1, wet=0.3, tone=8000)
    return finish(x, fade_in=0.001, fade_out=0.3, max_dur=1.95)


# Ghi file và kiểm tra

def file_names(name, count, ext):
    if count == 1:
        return [f"{name}.{ext}"]
    return [f"{name}_{i + 1}.{ext}" for i in range(count)]


def remove_stale(out_dir, name, keep):
    pat = re.compile(rf"^{re.escape(name)}(_\d+)?\.(ogg|wav)$")
    for f in os.listdir(out_dir):
        if pat.match(f) and f not in keep:
            os.remove(os.path.join(out_dir, f))


OGG_PAD_HEAD = 128
OGG_PAD_TAIL = 64


def write_audio(path, x, fmt, loop=False):
    import soundfile as sf
    if fmt == "ogg" and not loop:
        # Vorbis gây pre-echo trước cú đánh đầu file, thành tiếng click ở mẫu đầu.
        # Đệm 128 mẫu lặng (khoảng 3 ms) ở đầu và 64 mẫu ở cuối là đủ để mép về 0.
        x = np.concatenate([np.zeros(OGG_PAD_HEAD), x, np.zeros(OGG_PAD_TAIL)])
    if fmt == "ogg":
        # compression_level 0.4 tương đương Vorbis quality 0.6 (khoảng 80 đến 100 kbps với mono)
        sf.write(path, x.astype(np.float32), SR, format="OGG", subtype="VORBIS", compression_level=0.4)
    else:
        pcm = np.clip(np.round(x * 32767), -32768, 32767).astype(np.int16)
        sf.write(path, pcm, SR, format="WAV", subtype="PCM_16")


def read_audio(path):
    import soundfile as sf
    y, sr = sf.read(path, dtype="float64", always_2d=False)
    if y.ndim > 1:
        y = y.mean(axis=1)
    return y, sr


BANDS = np.geomspace(60, 16000, 33)


def band_profile(y):
    """Phổ năng lượng theo 32 dải log, đơn vị dB, đã trừ trung bình để so hình dạng phổ."""
    spec = np.abs(np.fft.rfft(y * np.hanning(len(y)))) ** 2
    fr = np.fft.rfftfreq(len(y), 1 / SR)
    prof = np.array([spec[(fr >= a) & (fr < b)].sum() + 1e-12 for a, b in zip(BANDS[:-1], BANDS[1:])])
    db = 10 * np.log10(prof / (prof.sum() + 1e-12))
    return np.maximum(db, -60) - np.mean(np.maximum(db, -60))


def measure(y, loop=False):
    dur = len(y) / SR
    peak = float(np.max(np.abs(y)))
    rms = float(np.sqrt(np.mean(y ** 2)))
    spec = np.abs(np.fft.rfft(y))
    fr = np.fft.rfftfreq(len(y), 1 / SR)
    centroid = float(np.sum(fr * spec) / (np.sum(spec) + 1e-12))
    m = dict(dur=dur, peak_db=20 * np.log10(peak + 1e-12), rms_db=20 * np.log10(rms + 1e-12),
             centroid=centroid, dc=float(np.mean(y)), edge=float(max(abs(y[0]), abs(y[-1]))),
             clipped=int(np.sum(np.abs(y) >= 0.999)))
    if loop:
        # bước nhảy ở chỗ nối so với bước nhảy lớn thông thường giữa hai mẫu liền nhau
        d = np.abs(np.diff(y))
        m["seam"] = float(abs(y[0] - y[-1]) / (np.percentile(d, 99) + 1e-12))
    return m


def problems_of(m, spec):
    p = []
    if m["peak_db"] < -12 or m["rms_db"] < -45:
        p.append("im lang")
    if m["peak_db"] > -0.5 or m["clipped"] > 0:
        p.append("clip")
    if m["dur"] > spec["max_dur"] or m["dur"] > 4.0:
        p.append("dai bat thuong")
    if m["dur"] < 0.03:
        p.append("qua ngan")
    if abs(m["dc"]) > 2e-3:
        p.append("DC")
    if spec["loop"]:
        if m["seam"] > 1.0:
            p.append("cho noi loop bi giat")
    elif m["edge"] > 0.003:
        p.append("click o mep")
    return p


def variant_distance(ya, yb, ma, mb):
    spec_d = float(np.mean(np.abs(band_profile(ya) - band_profile(yb))))
    cen_d = abs(ma["centroid"] - mb["centroid"]) / max(ma["centroid"], mb["centroid"])
    dur_d = abs(ma["dur"] - mb["dur"]) / max(ma["dur"], mb["dur"])
    return spec_d, cen_d, dur_d


def main():
    if hasattr(sys.stdout, "reconfigure"):
        sys.stdout.reconfigure(encoding="utf-8", errors="replace")
    ap = argparse.ArgumentParser(description="Sinh SFX cho NANO Sat Thu")
    ap.add_argument("only", nargs="*", help="chỉ sinh các tên âm này")
    ap.add_argument("--out", default=DEFAULT_OUT)
    ap.add_argument("--wav", action="store_true", help="xuất WAV 16 bit thay vì OGG Vorbis")
    ap.add_argument("--list", action="store_true", help="liệt kê tên âm rồi thoát")
    args = ap.parse_args()

    if args.list:
        for n, s in SOUNDS.items():
            print(f"{n:<16} {s['variants']} bien the, {s['category']}")
        return 0
    unknown = [n for n in args.only if n not in SOUNDS]
    if unknown:
        print("Khong co am:", ", ".join(unknown))
        return 2

    fmt = "wav" if args.wav else "ogg"
    os.makedirs(args.out, exist_ok=True)
    names = args.only or list(SOUNDS)

    manifest_path = os.path.join(args.out, "manifest.json")
    manifest = {"version": 1, "format": fmt, "sampleRate": SR, "channels": 1, "sounds": {}}
    if args.only and os.path.exists(manifest_path):
        with open(manifest_path, encoding="utf-8") as fh:
            old = json.load(fh)
        if old.get("format") == fmt:
            manifest["sounds"] = old.get("sounds", {})

    hdr = f"{'file':<22}{'dur s':>7}{'peak dB':>9}{'rms dB':>8}{'centroid':>10}  status"
    print(hdr)
    bad = 0
    report = []
    for name in names:
        spec = SOUNDS[name]
        files = file_names(name, spec["variants"], fmt)
        remove_stale(args.out, name, set(files))
        decoded = []
        for v, fname in enumerate(files):
            x = spec["fn"](v, rng_for(spec["seed"] * 10 + v))
            path = os.path.join(args.out, fname)
            write_audio(path, x, fmt, spec["loop"])
            y, _ = read_audio(path)
            m = measure(y, spec["loop"])
            prob = problems_of(m, spec)
            bad += bool(prob)
            decoded.append((y, m))
            extra = f" seam {m['seam']:.2f}" if spec["loop"] else ""
            status = ("ok" if not prob else "LOI " + ", ".join(prob)) + extra
            print(f"{fname:<22}{m['dur']:>7.3f}{m['peak_db']:>9.2f}{m['rms_db']:>8.1f}{m['centroid']:>10.0f}  {status}")
            report.append(dict(file=fname, size=os.path.getsize(path), **m))
        # biến thể phải khác nhau đo được
        if len(decoded) > 1:
            worst = None
            for i in range(len(decoded)):
                for j in range(i + 1, len(decoded)):
                    sd, cd, dd = variant_distance(decoded[i][0], decoded[j][0], decoded[i][1], decoded[j][1])
                    score = max(sd / 1.0, cd / 0.05, dd / 0.08)
                    if worst is None or score < worst[0]:
                        worst = (score, i, j, sd, cd, dd)
            score, i, j, sd, cd, dd = worst
            ok = score >= 1.0
            bad += not ok
            print(f"  {'bien the' :<20} cap gan nhat {i + 1}-{j + 1}: lech pho {sd:.2f} dB, "
                  f"lech trong tam {cd * 100:.1f}%, lech thoi luong {dd * 100:.1f}%  {'ok' if ok else 'LOI qua giong'}")
        manifest["sounds"][name] = {
            "files": files,
            "durations": [round(d[1]["dur"], 3) for d in decoded],
            "peakMs": [round(1000 * int(np.argmax(np.abs(d[0]))) / SR) for d in decoded],
            "duration": round(max(d[1]["dur"] for d in decoded), 3),
            "volume": spec["volume"],
            "cooldownMs": spec["cooldown"],
            "pick": spec["pick"],
            "loop": spec["loop"],
            "category": spec["category"],
        }

    manifest["sounds"] = {k: manifest["sounds"][k] for k in SOUNDS if k in manifest["sounds"]}
    with open(manifest_path, "w", encoding="utf-8") as fh:
        json.dump(manifest, fh, indent=2, ensure_ascii=False)
        fh.write("\n")

    total = sum(os.path.getsize(os.path.join(args.out, f)) for f in os.listdir(args.out)
                if f.endswith("." + fmt))
    print(f"{len(report)} file vua sinh, tong dung luong thu muc ({fmt}): {total / 1024:.1f} KB -> {args.out}")
    if bad:
        print(f"{bad} van de can xem lai")
    return 1 if bad else 0


if __name__ == "__main__":
    sys.exit(main())

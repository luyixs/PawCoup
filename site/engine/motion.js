// PawCoup procedural clips, gesture controller and offline animal effects.
(() => {
  'use strict';
  const { PI, sin, cos, min, max, hypot, atan2, abs, exp } = Math,
    tau = 2 * PI;
  const limit = (x) => max(0, min(1, x)),
    smooth = (x) => ((x = limit(x)), x * x * (3 - 2 * x));
  const range = (t, a, b) => smooth((t - a) / (b - a));
  const windowAt = (t, a, b, c, d) => range(t, a, b) * (1 - range(t, c, d));
  const pulse = (x, c, w) => exp(-(((x - c) / w) ** 2)),
    lerp = (a, b, u) => a + (b - a) * u;
  const data = PawRig.ANIMALS;
  const signatures = {
    capybara(p, t, u) {
      const hold = windowAt(t, 0.13, 0.32, 0.75, 0.93);
      p.sit = u;
      p.prop = hold;
      p.nod = -1.86 * pulse(t, 0.27, 0.04) + 0.5 * hold * sin(tau * t * 2);
      p.tilt = -0.13 * hold * sin(tau * t * 2);
      p.slide = -1.9 * hold * sin(tau * t * 2);
      p.lookY = 0.78 * hold;
      p.blink = windowAt(t, 0.42, 0.5, 0.64, 0.71);
      p.blush = 0.75 * hold;
      p.ear = 0.32 * cos(6 * tau * t) * u;
      p.belly = 0.33 * u;
    },
    panda(p, t, u) {
      p.sit = u;
      p.prop = windowAt(t, 0.1, 0.31, 0.83, 1);
      const bite = tau * t * 5;
      p.chew = (0.55 + 0.45 * cos(bite)) * p.prop;
      p.nod = (-1.3 + 0.95 * sin(bite)) * p.prop;
      p.twist = (0.16 * sin(t * tau * 2) - 0.11) * u;
      p.tilt = -0.105 * u;
      p.smile = pulse(t, 0.72, 0.08);
      p.accent = pulse(t, 0.74, 0.07);
      p.lookY = -0.57 * p.prop;
      p.blush = 0.48 * windowAt(t, 0.535, 0.724, 0.816, 0.962);
      p.belly = 0.3 * p.prop + 0.33 * p.smile;
    },
    redpanda(p, t, u) {
      // Load the hind feet, extend the trunk and *then* show the pads.
      const threat = windowAt(t, 0.115, 0.317, 0.79, 0.979);
      const dip = pulse(t, 0.102, 0.061);
      p.sit = windowAt(t, 0.043, 0.247, 0.827, 1);
      p.rise = threat;
      p.high = windowAt(t, 0.155, 0.351, 0.742, 0.931);
      p.nod = -3.68 * dip + 0.68 * threat * sin(tau * 3 * t - 0.4);
      p.bob += 1.08 * pulse(t, 0.32, 0.05) - 0.68 * pulse(t, 0.4, 0.057) - 1.2 * dip;
      p.squeeze = 0.65 * dip + 0.28 * threat;
      p.tilt = -0.054 * threat * sin(tau * 2.24 * t);
      p.twist = 0.066 * threat * sin(tau * 1.78 * t);
      p.slide = u * 1.84 * sin(4 * PI * t);
      p.tail = -0.45 * windowAt(t, 0.18, 0.42, 0.84, 1);
      p.ear = 0.22 * sin(4 * PI * t) * u;
      p.open = threat * (0.88 * pulse(t, 0.367, 0.069) + 0.53 * pulse(t, 0.657, 0.069));
      // The intimidating growl ends with a very unconvincing wink.
      p.wink = windowAt(t, 0.568, 0.645, 0.72, 0.831);
      p.blush = 0.84 * windowAt(t, 0.567, 0.656, 0.759, 0.918);
      p.flick = 0.18 * pulse(t, 0.359, 0.074);
      p.accent = pulse(t, 0.38, 0.1);
    },
    beaver(p, t, u) {
      p.sit = u;
      p.prop = windowAt(t, 0.08, 0.23, 0.85, 1);
      p.wash = windowAt(t, 0.13, 0.25, 0.42, 0.55);
      p.nod = (sin(tau * t * 5) - 1) * p.prop;
      p.tilt = 0.09 * sin(tau * t * 4) * u;
      p.smile = max(p.wash, pulse(t, 0.754, 0.072));
      p.blush = 0.65 * p.wash;
      p.belly = 0.53 * windowAt(t, 0.484, 0.613, 0.794, 0.924);
      p.bob += p.belly * sin(t * 37) * 1.24;
      p.tail = -0.7 * u + 0.23 * pulse(t, 0.77, 0.067);
      p.lean = -0.11 * p.wash + 0.055 * pulse(t, 0.71, 0.08);
      p.squeeze = u * (0.29 - 0.36 * sin(tau * t * 3.4));
    },
    rabbit(p, t, u) {
      const ears = windowAt(t, 0.07, 0.26, 0.77, 0.98);
      p.sit = u;
      p.rise = ears;
      p.alert = ears;
      p.high = ears;
      // One ear catches the sound ahead of the head. The tip damps the turn.
      p.listen = 0.47 * pulse(t, 0.33, 0.052) - 0.64 * pulse(t, 0.57, 0.045) + 0.39 * pulse(t, 0.7, 0.038);
      p.ear = ears * (0.357 * sin(tau * 2 * t) + 0.103 * sin(tau * 5 * t - 0.37));
      p.twist = 0.32 * sin(tau * 2 * t - 0.31) * ears;
      p.tilt = -0.72 * p.twist * 0.31;
      p.open = (0.78 + 0.144 * cos(4 * PI * t)) * ears;
      p.nod = 2 * pulse(t, 0.35, 0.11);
      p.accent = pulse(t, 0.27, 0.09);
      p.startle = 0.94 * pulse(t, 0.263, 0.044);
      p.blush = 0.56 * windowAt(t, 0.38, 0.573, 0.744, 0.88);
      p.lookX = 0.53 * p.listen;
    },
    hamster(p, t, u) {
      p.sit = u;
      p.prop = windowAt(t, 0.07, 0.25, 0.69, 0.86);
      p.chew = (0.5 + 0.5 * cos(tau * 10 * t)) * p.prop;
      p.puff = windowAt(t, 0.26, 0.75, 0.9, 1);
      p.nod = -2 * p.prop + p.chew * 1.5;
      p.smile = pulse(t, 0.79, 0.08);
      p.tilt = 0.12 * p.puff;
      p.blush = 0.71 * windowAt(t, 0.484, 0.705, 0.834, 0.985);
      p.belly = 0.64 * p.puff;
      p.lookY = -0.52 * p.prop;
    },
    teddy(p, t, u) {
      p.bow = windowAt(t, 0.07, 0.3, 0.71, 0.89);
      p.tail = sin(6 * tau * t) * u;
      p.open = u * 0.84;
      p.ear = sin(t * tau * 3) * u * 0.22 - 0.32 * pulse(t, 0.9, 0.05);
      p.twist = 0.15 * p.bow * sin(2 * tau * t - 0.415);
      p.lean = 0.12 * p.bow;
      p.nod = 2 * sin(tau * t * 3) * u;
      p.slide = 2.3 * u * sin(4 * PI * t);
      p.root.y = 8 * pulse(t, 0.86, 0.055);
      p.tilt = 0.18 * u;
      p.accent = pulse(t, 0.35, 0.12);
      p.wink = -windowAt(t, 0.511, 0.577, 0.666, 0.717);
      p.squash = 0.44 * pulse(t, 0.134, 0.052) - 0.39 * pulse(t, 0.84, 0.037) + 0.56 * pulse(t, 0.932, 0.045);
    },
    pig(p, t, u) {
      p.peck = windowAt(t, 0.03, 0.15, 0.25, 0.4);
      p.twist = 0.42 * sin(3 * tau * t) * p.peck + 0.13 * u;
      p.sit = windowAt(t, 0.27, 0.46, 0.87, 1);
      p.prop = windowAt(t, 0.38, 0.56, 0.84, 1);
      p.grump = windowAt(t, 0.24, 0.44, 0.86, 1);
      p.puff = p.grump;
      p.nod = -3 * p.grump;
      p.tilt = 0.128 * p.grump;
      p.lookX = 1.08 * p.grump - 2.18 * windowAt(t, 0.65, 0.717, 0.758, 0.85);
      p.flare = 0.66 * (pulse(t, 0.109, 0.037) + pulse(t, 0.22, 0.033) + pulse(t, 0.478, 0.063));
      p.blush = 0.4 * windowAt(t, 0.39, 0.459, 0.752, 0.946);
      p.ear += 0.27 * pulse(t, 0.42, 0.054) - 0.09 * pulse(t, 0.6, 0.044);
      p.tail = 0.7 * sin(tau * t * 4);
    },
    duck(p, t, u) {
      p.flap = (0.57 + 0.43 * sin(tau * t * 5)) * u;
      p.gait = u * 0.75;
      p.phase = tau * t * 3;
      p.grump = u;
      p.open = pulse(t, 0.65, 0.066);
      p.tilt = -0.11 * u;
      p.bob = 1.28 * p.flap;
      p.root.roll = 0.052 * u * sin(p.phase - 0.18);
      p.flare = 0.71 * p.open;
      p.pinch = 0.88 * pulse(t, 0.638, 0.044);
      p.lean = -0.14 * pulse(t, 0.613, 0.072) + 0.138 * pulse(t, 0.692, 0.036);
      p.twist = -0.154 * u * sin(tau * t * 1.31 - 0.31);
      p.tail = 0.82 * sin(p.phase);
    },
    chick(p, t, u) {
      p.prop = u;
      p.alert = windowAt(t, 0.04, 0.18, 0.73, 0.87);
      p.peck = max(pulse(t, 0.25, 0.061), pulse(t, 0.48, 0.049), pulse(t, 0.67, 0.054));
      p.flap = 0.3 * p.peck;
      p.open = 0.65 * pulse(t, 0.78, 0.08);
      p.twist = 0.26 * sin(tau * 1.6 * t) * u;
      p.twist += 0.13 * pulse(t, 0.25, 0.072) - 0.13 * pulse(t, 0.67, 0.07);
      p.root.y = 5 * pulse(t, 0.85, 0.058);
      p.tilt = -0.19 * pulse(t, 0.83, 0.116);
      p.smile = windowAt(t, 0.721, 0.791, 0.903, 0.981);
      p.flare = 0.69 * pulse(t, 0.84, 0.047);
    },
  };
  // Each reaction starts and ends at rest. A breath, a hold and a recovery
  // keep the important drawings readable on the small system cursor.
  const reactions = {
    capybara(p, t, w, b) {
      const drowse = w(0.11, 0.34, 0.63, 0.696);
      const dip = b(0.36, 0.07) + 1.61 * b(0.59, 0.064);
      const jolt = b(0.709, 0.047);
      p.sit = w(0, 0.16, 0.85, 1);
      p.nod = -4.3 * dip + 3.71 * jolt;
      p.bob = -1.4 * dip;
      p.tilt = -0.115 * dip + 0.14 * jolt;
      p.blink = drowse;
      p.ear = 0.86 * jolt - 0.34 * dip;
      p.open = 0.48 * dip;
      p.burst = w(0.35, 0.53, 0.6, 0.698);
      p.root.y = 4 * jolt;
      p.blush = w(0.715, 0.76, 0.857, 0.961);
    },
    panda(p, t, w, b) {
      // The second hiccup is smaller. Leave a beat to look down at the tummy.
      const sit = w(0.012, 0.194, 0.835, 0.993),
        inhale = w(0.152, 0.286, 0.307, 0.37);
      const hic = b(0.378, 0.041) + 0.65 * b(0.563, 0.032);
      const after = b(0.435, 0.04) + 0.57 * b(0.624, 0.046);
      p.sit = sit;
      p.belly = 0.73 * sit + 0.49 * inhale + 0.42 * after;
      p.clasp = w(0.117, 0.24, 0.782, 0.931);
      p.bob = 1.91 * inhale - 2.11 * after;
      p.nod = -3.41 * inhale + 4.41 * hic - 2.28 * after;
      p.root.y = 4.96 * hic;
      p.lean = -0.143 * inhale + 0.273 * hic - 0.145 * w(0.603, 0.66, 0.771, 0.855);
      p.tilt = -0.115 * sit + 0.21 * after;
      p.twist = 0.132 * b(0.719, 0.107);
      p.ear = 0.71 * hic - 0.27 * after;
      p.blink = inhale;
      p.startle = limit(1.49 * hic);
      p.open = 0.917 * hic;
      p.smile = w(0.692, 0.738, 0.805, 0.909);
      p.lookY = -0.94 * w(0.612, 0.66, 0.722, 0.792);
      p.squash = 0.68 * after - 0.47 * hic + 0.24 * inhale;
      p.burst = limit(1.42 * b(0.394, 0.062) + 0.79 * b(0.58, 0.055));
      p.blush = w(0.538, 0.686, 0.826, 0.948);
    },
    redpanda(p, t, w, b) {
      // A tiny bravado pose collapses into a surprised clutch of the paws.
      const sit = w(0.026, 0.165, 0.839, 0.987),
        jump = b(0.31, 0.081),
        recoil = w(0.237, 0.308, 0.485, 0.637);
      const load = b(0.188, 0.053),
        land = b(0.429, 0.056);
      p.sit = sit;
      p.rise = 0.43 * recoil;
      p.bob = -3.06 * load - 3.5 * land + 1.48 * b(0.495, 0.061);
      p.lean = -0.11 * load + 0.194 * jump - 0.141 * w(0.59, 0.676, 0.775, 0.92);
      p.root.y = 12.66 * jump;
      p.nod = 2.7 * recoil - 2.35 * land;
      p.liftL = 0.31 * w(0.055, 0.112, 0.173, 0.267);
      p.liftR = 0.4 * w(0.079, 0.16, 0.227, 0.295);
      p.clasp = w(0.195, 0.304, 0.659, 0.832);
      p.startle = w(0.188, 0.265, 0.451, 0.547);
      p.flat = 0.83 * w(0.052, 0.092, 0.138, 0.214);
      p.twist = -0.21 * w(0.429, 0.551, 0.619, 0.721) + 0.28 * w(0.623, 0.697, 0.796, 0.936);
      p.tilt = 0.171 * jump - 0.16 * land + 0.16 * b(0.669, 0.098);
      p.slide = 2.76 * jump + recoil * sin(t * 44) * 0.91;
      p.ear = -0.83 * recoil + 0.42 * b(0.6, 0.054);
      p.open = 0.87 * recoil;
      p.lookX = 1.23 * p.twist;
      p.flick = w(0.187, 0.356, 0.536, 0.826);
      p.tail = 0.56 * sin(tau * t * 2.24) * sit;
      p.squash = 0.78 * load - 0.83 * jump + 0.88 * land;
      p.blush = w(0.445, 0.538, 0.832, 0.956);
      p.wink = -w(0.582, 0.646, 0.748, 0.847);
      p.burst = w(0.262, 0.371, 0.536, 0.738);
    },
    beaver(p, t, w, b) {
      const sit = w(0.026, 0.197, 0.824, 0.98),
        sneak = w(0.424, 0.56, 0.69, 0.789);
      p.sit = sit;
      p.lean = -0.133 * sit + 0.24 * sneak;
      p.hideL = w(0.16, 0.323, 0.758, 0.904);
      p.hideR = w(0.139, 0.292, 0.781, 0.937) * (1 - 0.92 * sneak);
      p.nod = -3.15 * p.hideL + 3.8 * sneak;
      p.tilt = -0.248 * sneak + 0.094 * b(0.265, 0.06);
      p.twist = 0.176 * sneak;
      p.ear = 0.29 * b(0.529, 0.052);
      p.wink = -p.hideL;
      p.blink = max(w(0.213, 0.293, 0.431, 0.547), w(0.718, 0.764, 0.817, 0.899));
      p.blush = w(0.118, 0.342, 0.822, 0.949);
      p.lookX = 0.96 * sneak;
      p.lookY = 0.71 * sneak;
      p.tail = -0.62 * sit + 0.52 * sin(5 * tau * t) * sit;
      p.flick = 0.59 * b(0.355, 0.063) + 0.72 * b(0.718, 0.062);
      p.squeeze = 0.6 * b(0.34, 0.13) - 0.31 * sneak;
      p.burst = w(0.477, 0.61, 0.683, 0.809);
    },
    rabbit(p, t, w, b) {
      // Bend from the ear roots, then let the two tips fall out of sync.
      const sit = w(0.05, 0.214, 0.837, 0.994),
        jump = b(0.197, 0.052),
        peek = w(0.465, 0.592, 0.674, 0.815);
      p.sit = sit;
      p.root.y = 7.65 * jump;
      p.earL = w(0.212, 0.382, 0.674, 0.86);
      p.earR = w(0.238, 0.408, 0.689, 0.815) * (1 - 0.826 * peek);
      p.ear = 0.18 * jump + 0.19 * b(0.861, 0.055);
      p.tilt = 0.113 * b(0.306, 0.134) - 0.233 * peek;
      p.twist = 0.147 * peek;
      p.nod = 2.7 * jump - 2.78 * p.earL + 2.12 * peek;
      p.listen = 0.34 * b(0.723, 0.037) - 0.32 * b(0.85, 0.11);
      p.lean = -0.17 * p.earL + 0.28 * peek;
      p.clasp = w(0.14, 0.302, 0.728, 0.889);
      p.blink = w(0.265, 0.343, 0.441, 0.532);
      p.wink = -p.earL;
      p.open = 0.33 * peek;
      p.startle = 0.56 * jump;
      p.blush = w(0.153, 0.322, 0.794, 0.982);
      p.squash = 0.44 * b(0.126, 0.039) - 0.52 * jump + 0.55 * b(0.286, 0.051);
      p.burst = w(0.519, 0.604, 0.688, 0.83);
    },
    hamster(p, t, w, b) {
      const sit = w(0.01, 0.194, 0.804, 0.983),
        hold = w(0.13, 0.395, 0.635, 0.726),
        pop = b(0.728, 0.058);
      p.sit = sit;
      p.puff = hold;
      p.belly = 0.71 * hold;
      p.clasp = w(0.108, 0.247, 0.683, 0.814);
      p.bob = 1.7 * hold + 1.08 * hold * sin(t * 69);
      p.nod = -2.2 * hold + 2.03 * pop;
      p.tilt = 0.087 * hold * sin(t * 44) - 0.18 * pop;
      p.lean = 0.123 * hold + 0.21 * pop;
      p.ear = 0.51 * pop;
      p.root.y = 6.8 * pop;
      p.squash = 0.234 * hold - 0.57 * pop + 0.35 * b(0.785, 0.029);
      p.blush = 0.94 * hold;
      p.hesitate = hold;
      p.smile = w(0.665, 0.707, 0.776, 0.84);
      p.open = 0.73 * pop;
      p.burst = w(0.349, 0.463, 0.608, 0.71);
    },
    teddy(p, t, w, b) {
      const one = w(0.066, 0.193, 0.31, 0.435),
        two = w(0.319, 0.481, 0.646, 0.756),
        leap = b(0.792, 0.053);
      p.sit = w(0.012, 0.149, 0.599, 0.784);
      p.tilt = -0.381 * one + 0.499 * two - 0.109 * leap;
      p.twist = 0.27 * one - 0.22 * two;
      p.lookX = -0.74 * one + 0.92 * two;
      p.listen = 0.88 * one - 0.97 * two;
      p.ear = 0.79 * b(0.445, 0.054) - 0.61 * b(0.842, 0.055);
      p.liftR = 0.81 * two;
      p.lean = 0.164 * two;
      p.bow = 0.69 * w(0.673, 0.75, 0.812, 0.974);
      p.nod = 1.9 * one + 2.97 * two;
      p.blink = b(0.369, 0.031);
      p.wink = -w(0.668, 0.735, 0.831, 0.893);
      p.open = 0.2 * one + 0.33 * two + 0.59 * w(0.661, 0.755, 0.861, 0.956);
      p.hesitate = two;
      p.tail = 0.97 * sin(tau * 6 * t) * w(0.03, 0.112, 0.92, 0.99);
      p.root.y = 6.78 * leap;
      p.burst = w(0.337, 0.485, 0.646, 0.768);
    },
    pig(p, t, w, b) {
      const sit = w(0.027, 0.216, 0.832, 0.986);
      const huff = w(0.16, 0.309, 0.787, 0.958),
        kick = b(0.325, 0.05) - b(0.49, 0.044) + b(0.639, 0.047);
      const impact = b(0.392, 0.031) + b(0.551, 0.033) + b(0.709, 0.033);
      p.sit = 0.72 * sit;
      p.prop = 0.97 * huff;
      p.stamp = kick;
      p.bob = -2.98 * impact + 0.88 * Math.abs(kick);
      p.slide = -2.61 * kick;
      p.twist = 0.163 * kick - 0.194 * huff;
      p.nod = 1.46 * Math.abs(kick) - 3.12 * impact;
      p.lean = 0.11 * huff - 0.08 * impact;
      p.tilt = 0.135 * kick - 0.134 * huff;
      p.puff = huff;
      p.grump = huff;
      p.blush = 0.71 * huff;
      p.lookX = -1.1 * huff;
      p.pinch = w(0.417, 0.494, 0.596, 0.664);
      p.ear = -0.69 * impact + 0.54 * Math.abs(kick);
      p.flare = 0.88 * impact;
      p.tail = sin(t * 36) * huff;
      p.squash = 0.77 * impact;
      p.burst = limit(0.92 * b(0.43, 0.066) + b(0.59, 0.065) + b(0.747, 0.079));
    },
    duck(p, t, w, b) {
      // The phone stays inside the span of both wings, even during a swipe.
      const phone = w(0.029, 0.219, 0.817, 0.961),
        read = w(0.066, 0.24, 0.747, 0.896);
      const first = b(0.268, 0.061),
        second = b(0.441, 0.047),
        third = b(0.659, 0.041);
      p.phone = phone;
      p.swipe = first + second + 0.94 * third;
      p.lean = -0.183 * read + 0.117 * third;
      p.nod = -2.96 * read + 1.84 * p.swipe;
      p.tilt = -0.072 * first + 0.102 * second - 0.164 * third;
      p.twist = 0.139 * first - 0.162 * second + 0.08 * third;
      p.lookY = -1.04 * read;
      p.flat = 0.95 * w(0.116, 0.207, 0.293, 0.382);
      p.grump = w(0.274, 0.479, 0.757, 0.939);
      p.blink = b(0.369, 0.031);
      p.open = 0.62 * w(0.673, 0.716, 0.744, 0.851);
      p.bob = -1.11 * p.swipe + 0.93 * third;
      p.tail = -0.87 * phone + 0.42 * sin(t * 29) * read;
      p.flare = 0.96 * p.grump;
      p.blush = 0.48 * p.grump;
      p.burst = w(0.48, 0.574, 0.715, 0.865);
    },
    chick(p, t, w, b) {
      const inhale = w(0.036, 0.384, 0.402, 0.494),
        sneeze = b(0.47, 0.035),
        jump = b(0.538, 0.073),
        settle = b(0.627, 0.052);
      p.lean = 0.339 * inhale - 0.249 * sneeze + 0.127 * jump;
      p.nod = 4.96 * inhale - 5.26 * sneeze + 2.6 * jump - 2.31 * settle;
      p.lookY = 1.21 * inhale;
      p.tilt = 0.1 * inhale - 0.232 * jump + 0.11 * settle;
      p.root.y = 11.95 * jump;
      p.open = limit(0.48 * inhale + 1.46 * sneeze + 0.71 * b(0.532, 0.074));
      p.pinch = w(0.329, 0.406, 0.481, 0.541);
      p.startle = w(0.484, 0.55, 0.679, 0.832);
      p.squash = 0.48 * inhale - 0.78 * sneeze - 0.37 * jump + 0.89 * settle;
      p.bob = -2.12 * inhale - 2.68 * settle;
      p.flap = limit(0.27 * inhale + w(0.396, 0.472, 0.565, 0.74) + 0.16 * settle);
      p.flare = jump + 0.51 * settle;
      p.burst = w(0.412, 0.495, 0.565, 0.704);
      p.twist = 0.269 * b(0.81, 0.072);
    },
  };
  // Friendly responses. The paws, ears or bill carry the acting so that
  // each response still makes sense when the decorative marks are hidden.
  const greetings = {
    capybara(p, t, w, b) {
      const hug = w(0.19, 0.347, 0.68, 0.86);
      p.sit = w(0, 0.18, 0.848, 1);
      p.coy = hug;
      p.joy = hug;
      p.blush = hug;
      p.smile = w(0.31, 0.4, 0.68, 0.79);
      p.tilt = 0.24 * cos(tau * 2 * t) * hug;
      p.twist = -0.14 * hug;
      p.slide = 2.77 * sin(tau * 2 * t) * hug;
      p.nod = 1.67 * b(0.38, 0.053) - 2.45 * b(0.54, 0.063);
      p.heart = w(0.31, 0.461, 0.721, 0.833);
      p.send = w(0.437, 0.7, 0.74, 0.88);
    },
    panda(p, t, w, b) {
      const sit = w(0.012, 0.192, 0.831, 0.992),
        open = w(0.168, 0.355, 0.559, 0.753);
      const hug = w(0.515, 0.672, 0.812, 0.949),
        lift = b(0.361, 0.071);
      p.sit = sit;
      p.invite = open;
      p.clasp = hug;
      p.belly = 0.61 * sit;
      p.bob = 1.74 * lift - 1.62 * hug;
      p.nod = -2.83 * b(0.162, 0.059) + 2.86 * lift - 1.38 * hug;
      p.tilt = 0.131 * open - 0.216 * hug;
      p.twist = -0.13 * open + 0.143 * hug;
      p.open = 0.92 * open;
      p.smile = w(0.365, 0.426, 0.816, 0.907);
      p.blush = w(0.153, 0.289, 0.835, 0.966);
      p.ear = 0.29 * lift - 0.32 * b(0.681, 0.06);
      p.heart = w(0.331, 0.455, 0.736, 0.845);
      p.send = w(0.376, 0.661, 0.718, 0.882);
      p.squash = 0.53 * b(0.161, 0.067) - 0.25 * lift + 0.38 * hug;
    },
    redpanda(p, t, w, b) {
      const up = w(0.037, 0.234, 0.792, 0.987),
        wave = w(0.122, 0.317, 0.707, 0.914);
      const beat = b(0.364, 0.055) + 0.74 * b(0.579, 0.059);
      p.sit = up;
      p.rise = 0.38 * up;
      p.highFive = wave;
      p.flick = 0.79 * w(0.177, 0.451, 0.661, 0.934);
      p.slide = -2.23 * wave + 1.35 * beat;
      p.bob = 2.95 * beat - 1.61 * b(0.466, 0.04);
      p.root.y = 4.06 * beat;
      p.nod = 1.14 * beat;
      p.tilt = 0.204 * wave - 0.084 * beat;
      p.twist = 0.163 * wave;
      p.tail = 0.7 * sin(4 * PI * t) * up;
      p.wink = -w(0.25, 0.345, 0.547, 0.647);
      p.open = 0.82 * wave;
      p.blush = 0.88 * up;
      p.ear = 0.403 * sin(5 * PI * t) * wave;
      p.joy = beat;
      p.accent = limit(0.96 * beat);
    },
    beaver(p, t, w, b) {
      const sit = w(0.036, 0.207, 0.803, 0.994),
        lift = w(0.159, 0.336, 0.664, 0.852);
      const rock = lift * sin(2 * tau * t + 0.58);
      p.sit = sit;
      p.gift = lift;
      p.joy = w(0.243, 0.412, 0.68, 0.799);
      p.tilt = -0.195 * rock;
      p.twist = 0.131 * rock;
      p.slide = 1.83 * rock;
      p.lean = 0.184 * lift;
      p.bob = 1.33 * rock;
      p.nod = -3.47 * b(0.193, 0.069) + 2.71 * b(0.431, 0.066);
      p.tail = 0.71 * sin(4 * tau * t) * lift;
      p.flick = 0.38 * lift;
      p.blink = b(0.227, 0.031);
      p.smile = w(0.397, 0.483, 0.678, 0.766);
      p.blush = 0.84 * lift;
      p.belly = 0.55 * lift;
      p.open = 0.97 * lift;
    },
    rabbit(p, t, w, b) {
      const stand = w(0.041, 0.239, 0.748, 0.99),
        ears = w(0.161, 0.408, 0.64, 0.856);
      const bounce = b(0.225, 0.059) + 0.73 * b(0.741, 0.062);
      p.sit = stand;
      p.rise = 0.41 * stand;
      p.alert = stand;
      p.root.y = 7.74 * bounce;
      p.bob = -1.96 * b(0.303, 0.035);
      p.clasp = stand;
      p.loveEars = ears;
      p.tilt = -0.102 * ears + 0.087 * bounce;
      p.twist = 0.084 * stand;
      p.listen = 0.45 * b(0.187, 0.052) - 0.46 * b(0.869, 0.043);
      p.ear = 0.2 * bounce;
      p.smile = w(0.314, 0.424, 0.596, 0.689);
      p.wink = w(0.53, 0.613, 0.727, 0.853);
      p.blush = stand;
      p.joy = ears;
      p.open = 0.46 * ears;
      p.nod = 1.09 * bounce;
      p.heart = w(0.371, 0.502, 0.616, 0.731);
    },
    hamster(p, t, w, b) {
      const sit = w(0.011, 0.164, 0.807, 0.991),
        offer = w(0.239, 0.44, 0.709, 0.841);
      p.sit = sit;
      p.prop = w(0.091, 0.23, 0.842, 0.949);
      p.offer = offer;
      p.chew = 0.35 * w(0.157, 0.21, 0.267, 0.361) * (0.5 + 0.5 * cos(12 * tau * t));
      p.puff = 0.49 * w(0.102, 0.313, 0.69, 0.873);
      p.tilt = 0.147 * offer;
      p.twist = -0.141 * offer;
      p.nod = -3.56 * b(0.21, 0.084) + 1.47 * offer + 0.82 * b(0.66, 0.045);
      p.blush = 0.79 * offer;
      p.belly = 0.64 * offer;
      p.joy = offer;
      p.blink = b(0.269, 0.031);
      p.wink = w(0.692, 0.751, 0.791, 0.892);
      p.lookY = -0.63 * offer;
      p.open = 0.54 * offer;
      p.accent = b(0.527, 0.102);
    },
    teddy(p, t, w, b) {
      const crouch = w(0.032, 0.161, 0.207, 0.346),
        fly = w(0.235, 0.386, 0.531, 0.698);
      const jump = b(0.443, 0.133),
        land = b(0.678, 0.062);
      p.bow = crouch + 0.32 * land;
      p.leap = fly;
      p.root.y = 16.67 * jump;
      p.bob = -3.12 * land;
      p.tail = 0.924 * sin(6 * tau * t) * w(0.01, 0.139, 0.866, 0.985);
      p.nod = 3.77 * jump - 2.21 * land;
      p.squash = 0.63 * crouch - 0.42 * jump + 0.84 * land;
      p.ear = -1.22 * jump + 0.51 * land;
      p.tilt = -0.159 * fly + 0.212 * b(0.798, 0.09);
      p.twist = -0.146 * fly;
      p.joy = fly;
      p.smile = w(0.302, 0.391, 0.585, 0.656);
      p.open = w(0.092, 0.291, 0.801, 0.916);
      p.blush = 0.62 * fly;
      p.heart = w(0.412, 0.534, 0.681, 0.826);
      p.send = w(0.412, 0.652, 0.751, 0.851);
    },
    pig(p, t, w, b) {
      const sit = w(0.038, 0.231, 0.783, 0.989),
        cheeks = w(0.179, 0.392, 0.727, 0.889);
      const swivel = sin(2 * tau * t - 0.37) * cheeks;
      p.sit = sit;
      p.coy = cheeks;
      p.joy = cheeks;
      p.ear = 0.56 * cheeks * sin(tau * 4 * t);
      p.tilt = 0.241 * cheeks + 0.074 * swivel;
      p.twist = 0.17 * swivel;
      p.blink = b(0.159, 0.026);
      p.lookX = -0.49 * cheeks;
      p.blush = w(0.138, 0.31, 0.787, 0.94);
      p.smile = w(0.327, 0.437, 0.647, 0.714);
      p.puff = 0.72 * cheeks;
      p.flare = 0.41 * cheeks;
      p.nod = -1.61 * cheeks + 0.64 * swivel;
      p.slide = 1.69 * swivel;
      p.tail = sin(6 * tau * t) * sit;
      p.heart = w(0.327, 0.526, 0.65, 0.815);
      p.send = w(0.34, 0.628, 0.694, 0.852);
    },
    duck(p, t, w, b) {
      const stand = w(0.037, 0.198, 0.812, 0.98),
        blow = w(0.162, 0.369, 0.578, 0.796);
      const throwKiss = w(0.364, 0.553, 0.691, 0.837);
      p.kiss = blow;
      p.send = throwKiss;
      p.joy = stand;
      p.heart = w(0.41, 0.532, 0.669, 0.805);
      p.tilt = 0.132 * stand - 0.24 * throwKiss;
      p.twist = 0.33 * blow;
      p.lean = 0.117 * blow + 0.193 * throwKiss;
      p.nod = -1.9 * b(0.217, 0.054) + 2.23 * throwKiss;
      p.wink = w(0.379, 0.464, 0.586, 0.713);
      p.blink = b(0.286, 0.056);
      p.flap = 0.43 * stand + 0.35 * throwKiss;
      p.root.roll = 0.136 * throwKiss;
      p.tail = 0.61 * sin(4 * tau * t) * stand;
      p.blush = 0.83 * blow;
    },
    chick(p, t, w, b) {
      const up = w(0.176, 0.371, 0.61, 0.783),
        sweep = sin(6 * tau * t - 1.38);
      const flap = w(0.071, 0.211, 0.701, 0.857),
        land = b(0.796, 0.054);
      p.flap = (0.658 + 0.342 * sweep) * flap;
      p.tuck = up;
      p.bob = -2.11 * b(0.136, 0.04) - 2.34 * land;
      p.root.y = up * (13.92 + 2.54 * sin(6 * tau * t - 2.32));
      p.tilt = -0.13 * up;
      p.root.roll = -0.08 * up;
      p.twist = -0.21 * sin(tau * t) * up;
      p.flare = 0.73 * up;
      p.open = up;
      p.smile = w(0.215, 0.336, 0.634, 0.722);
      p.joy = up;
      p.blush = 0.83 * up;
      p.squash = 0.43 * land - 0.36 * up + 0.32 * b(0.154, 0.06);
      p.accent = w(0.263, 0.382, 0.704, 0.789);
    },
  };
  function reaction(p, id, t, sequence) {
    p.blink = 0;
    p.bob = 0;
    p.ear = 0;
    p.tail = 0;
    const gate = windowAt(t, 0, 0.04, 0.968, 1);
    sequence[id](
      p,
      t,
      (a, b, c, d) => windowAt(t, a, b, c, d),
      (c, w) => gate * pulse(t, c, w),
    );
  }
  // A pair of sine/cosine channels allows the animator to transport a
  // wave along the tail. Mixing the channels is continuous across phase 0.
  // The paddle turns from the hip, the ringed brush follows more slowly
  // and the puppy makes two eager beats per walking stride.
  const beats = {
    redpanda: [4, 1, 1, 4, 3, 3],
    teddy: [9, 2, 1, 8, 6, 7],
    beaver: [3, 1, 1, 3, 3, 2],
  };
  function tailBeat(p, name, id, t, k, loop) {
    const cycles = beats[id];
    if (!cycles || name === 'roll' || name === 'sleep') return;
    const slot = { idle: 0, walk: 1, run: 2, sit: 3, loading: 4, stretch: 5 }[name];
    const count =
      slot === undefined
        ? max(1, Math.round(clips[name].duration * (id === 'teddy' ? 2.84 : 1.19)))
        : cycles[slot];
    const ease = loop ? 1 : windowAt(t, 0, 0.141, 0.847, 1);
    const phase = k * count + 0.37 * sin(k) + 0.21 * sin(2 * k) + (id === 'teddy' ? 0.17 : -0.47);
    const strength =
      (0.82 + 0.18 * cos(k * (count > 3 ? 2 : 1) - 0.51)) *
      ease *
      (1 - p.fold) *
      (1 - 0.39 * p.flick) *
      (1 - 0.15 * p.fast);
    p.wagX = strength * sin(phase);
    p.wagY = strength * cos(phase);
  }
  // Normalized time. A long wheel gesture connects the two constant
  // speed sections directly, with no stand-up frame between revolutions.
  const takeoff = 0.04,
    packed = 0.22,
    landing = 0.72,
    upright = 0.92;
  const revolution = (upright + landing - packed - takeoff) * 0.5;
  function angleAt(t) {
    if (t < packed) return (tau * max(0, t - takeoff) ** 2) / (2 * (packed - takeoff) * revolution);
    if (t > landing) return tau * (1 - max(0, upright - t) ** 2 / (2 * (upright - landing) * revolution));
    return (tau * (t - 0.5 * (packed + takeoff))) / revolution;
  }
  function pose(name, t, id = PawRig.animal) {
    const p = PawRig.rest(),
      meta = clips[name],
      loop = meta.loop;
    t = loop ? ((t % 1) + 1) % 1 : limit(t);
    const k = tau * t,
      vibe = sin(k),
      u = windowAt(t, 0.01, 0.2, 0.82, 1);
    p.clock = k;
    p.bob = 0.85 * vibe;
    p.ear = 0.16 * pulse(t, 0.68, 0.055);
    p.blink = max(pulse(t, 0.31, 0.019), pulse(t, 0.82, 0.018));
    p.tail = 0.36 * vibe;
    switch (name) {
      case 'idle':
        p.twist = 0.115 * sin(k * 2);
        p.tilt = 0.055 * vibe;
        p.nod = 0.53 * cos(k);
        p.squeeze = 0.19 * cos(k * 2);
        // Each animal notices something, holds for a beat and settles back.
        if (id === 'capybara') {
          p.blink = max(p.blink, windowAt(t, 0.414, 0.5, 0.616, 0.68));
          p.nod -= 1.74 * pulse(t, 0.59, 0.071);
          p.ear += 0.31 * pulse(t, 0.79, 0.062);
        } else if (id === 'panda') {
          p.lean = -0.148 * windowAt(t, 0.36, 0.5, 0.635, 0.784);
          p.tilt += 0.093 * pulse(t, 0.647, 0.085);
          p.nod -= 1.39 * pulse(t, 0.51, 0.081);
        } else if (id === 'redpanda') {
          const watch = windowAt(t, 0.565, 0.65, 0.76, 0.927);
          p.twist += 0.223 * watch;
          p.tilt -= 0.073 * watch;
          p.tail = 0.59 * sin(k - 0.43);
        } else if (id === 'beaver') {
          p.twist += 0.186 * windowAt(t, 0.05, 0.194, 0.271, 0.394);
          p.chew = 0.6 * pulse(t, 0.58, 0.11) * (0.5 + 0.5 * cos(k * 13));
          p.nod += p.chew * 1.54;
        } else if (id === 'rabbit') {
          p.listen = 0.9 * pulse(t, 0.202, 0.057) - 0.87 * pulse(t, 0.636, 0.094);
          p.ear += 0.13 * pulse(t, 0.212, 0.093) * sin(k * 7);
          p.twist += 0.124 * windowAt(t, 0.206, 0.31, 0.4, 0.468);
          p.chew = 0.74 * (0.5 + 0.5 * cos(k * 11)) * (0.4 + 0.6 * pulse(t, 0.74, 0.114));
        } else if (id === 'hamster') {
          p.lean = 0.123 * windowAt(t, 0.322, 0.452, 0.6, 0.732);
          p.puff = 0.14 * (0.5 + 0.5 * cos(k * 4));
          p.nod += 0.97 * pulse(t, 0.245, 0.109) * sin(k * 10);
        } else if (id === 'teddy') {
          p.tail = 0.75 * sin(k * 4 - 0.49);
          p.tilt += 0.25 * windowAt(t, 0.146, 0.258, 0.436, 0.569);
          p.ear -= 0.27 * pulse(t, 0.301, 0.07);
          p.open = 0.33 * windowAt(t, 0.49, 0.596, 0.86, 0.97);
        } else if (id === 'pig') {
          p.peck = 0.25 * windowAt(t, 0.316, 0.43, 0.569, 0.715);
          p.ear += 0.174 * pulse(t, 0.114, 0.047) - 0.152 * pulse(t, 0.155, 0.051);
        } else if (id === 'duck') {
          p.twist += 0.231 * windowAt(t, 0.53, 0.648, 0.79, 0.936);
          p.flap = 0.113 * pulse(t, 0.38, 0.1) * (0.5 + 0.5 * cos(k * 9));
          p.tail = 0.63 * sin(4 * k);
        } else if (id === 'chick') {
          p.nod += 1.26 * sin(4 * k);
          p.twist +=
            0.213 * windowAt(t, 0.088, 0.138, 0.233, 0.304) - 0.163 * windowAt(t, 0.414, 0.472, 0.541, 0.677);
          p.tilt -= 0.104 * pulse(t, 0.77, 0.07);
        }
        break;
      case 'walk':
      case 'run': {
        const fast = +(name === 'run'),
          spring = max(0, -cos(k));
        p.phase = k;
        p.gait = 1;
        p.fast = fast;
        p.blink = 0;
        p.bob = (id === 'panda' ? 0.88 : 1.4) * sin(k * 2);
        p.tail = 0.64 * sin(k - 0.7);
        p.root.y = (fast ? 4 : 0) * spring;
        p.nod = 0.82 * cos(2 * k - 0.6);
        p.tilt = 0.065 * vibe;
        p.ear = 0.13 * cos(k);
        if (id === 'rabbit') {
          // Both hind feet push off together, the forepaws meet the ground first.
          const air = limit((cos(k - 0.036) + 0.46) / 1.46);
          p.root.y = (6.91 + fast * 6.46) * smooth(air);
          p.bob = -1.81 * cos(k - 2.97);
          p.nod = 1.92 * cos(k + 0.74);
          p.lean = -0.154 * sin(k - 0.36);
          p.tilt = 0.034 * sin(k);
          p.ear = 0.134 * sin(k - 1.05);
        }
        if (id === 'duck') {
          p.root.roll = 0.085 * vibe;
          p.twist = -0.1 * vibe;
          p.flap = 0.14 * (1 + cos(k * 2));
        }
        if (id === 'chick') {
          p.nod = 2 * sin(k * 2);
          p.twist = 0.07 * sin(k * 2);
        }
        if (id === 'teddy') {
          p.ear = 0.37 * cos(2 * k - 0.48);
          p.open = 0.55 + 0.24 * cos(k);
        }
        if (id === 'redpanda') {
          p.tail = 0.77 * sin(k - 0.65);
          p.tilt = 0.043 * sin(k);
          p.nod = 0.76 * cos(2 * k - 0.51);
        }
        if (id === 'panda') {
          p.bob = 1.22 * sin(2 * k - 0.61);
          p.tilt = 0.069 * cos(k - 0.94);
          p.nod = 0.87 * sin(2 * k - 1.45);
          p.twist = 0.071 * cos(k - 0.26);
          p.ear = 0.23 * sin(2 * k - 1.98);
          p.squeeze = 0.49 * cos(2 * k - 0.41);
        }
        if (id === 'pig') {
          p.ear = 0.347 * sin(k * 2 - 0.5);
          p.twist = 0.063 * cos(k);
          p.lean = 0.086 * sin(2 * k - 0.83);
          p.bob = 1.33 * sin(2 * k - 0.51);
          p.tilt = 0.085 * cos(k - 0.27);
          p.puff = 0.127 + 0.115 * cos(k * 2 - 0.72);
          p.tail = 0.95 * cos(k - 1.74);
        }
        if (id === 'capybara') {
          p.slide = 1.65 * sin(k - 0.46);
          p.bob = 0.83 * sin(k * 2);
          p.nod = 0.64 * cos(k * 2 - 0.42);
          p.ear = 0.25 * cos(k * 2 + 0.81);
        }
        if (id === 'beaver') p.slide = 0.67 * sin(k - 0.32);
        if (id === 'hamster') {
          p.bob = 0.79 * sin(k * 2 - 0.51);
          p.nod = 0.59 * cos(k * 2 - 0.64);
          p.tilt = 0.037 * cos(k - 0.99);
          p.puff = 0.205 + 0.13 * sin(k - 0.45);
          p.chew = 0.24 + 0.184 * cos(k * 2 - 1.11);
          p.twist = 0.052 * cos(k - 0.29);
        }
        break;
      }
      case 'loading':
      case 'sit':
        p.sit = 1;
        p.tilt = vibe * 0.08;
        p.loading = +(name === 'loading');
        p.clock = k * (p.loading ? 3 : 1);
        break;
      case 'lieDown':
        p.sit = 1 - range(t, 0.12, 0.75);
        p.fold = range(t, 0.12, 0.95);
        p.blink = max(p.blink, p.fold);
        p.bob = 0;
        break;
      case 'sleep':
        p.fold = 1;
        p.blink = 1;
        p.snore = 1;
        p.bob = 0.92 * vibe;
        p.ear = 0.061 * sin(k * 3);
        p.squeeze = 0.51 * sin(k - 0.35);
        p.lean = -0.028 * cos(k - 0.19);
        p.tail = (id === 'teddy' ? 0.125 : 0.231) * vibe;
        break;
      case 'wake':
        p.fold = 1 - range(t, 0.16, 0.72);
        p.blink = 1 - range(t, 0.05, 0.48);
        p.open = pulse(t, 0.55, 0.17);
        p.reach = 0.81 * windowAt(t, 0.346, 0.616, 0.788, 0.991);
        p.lookY = 0.69 * windowAt(t, 0.24, 0.44, 0.68, 0.82);
        p.nod = 2 * u;
        break;
      case 'pawLeft':
      case 'pawRight':
      case 'pawBoth': {
        const hit = windowAt(t, 0.02, 0.26, 0.28, 0.53),
          both = name === 'pawBoth';
        p.liftL = name === 'pawRight' ? 0 : hit;
        p.liftR = name === 'pawLeft' ? 0 : hit;
        p.reach = 0.38 * pulse(t, 0.48, 0.102);
        p.bob = -3 * pulse(t, 0.58, 0.123);
        p.tilt = (p.liftL - p.liftR) * 0.18;
        p.blink = pulse(t, 0.51, 0.094);
        p.root.y = both ? 6 * hit : 0;
        if (id === 'rabbit') p.listen = (p.liftR - p.liftL) * 0.89;
        if (id === 'teddy') p.ear = -0.51 * pulse(t, 0.62, 0.13);
        if (id === 'hamster') p.puff = 0.43 * hit;
        if (id === 'pig') p.flare = 0.76 * hit;
        if (id === 'chick') p.flare = 0.81 * hit;
        if (both && (id === 'redpanda' || id === 'duck')) p.pinch = hit;
        if (both && (id === 'beaver' || id === 'panda')) p.smile = hit;
        break;
      }
      case 'spinFall':
        p.root.yaw = tau * range(t, 0, 0.57);
        p.root.y = 7 * windowAt(t, 0, 0.2, 0.42, 0.59);
        p.fold = windowAt(t, 0.42, 0.6, 0.81, 1);
        p.swirl = windowAt(t, 0.35, 0.58, 0.78, 0.95);
        p.tilt = 0.36 * sin(k * 3) * u;
        break;
      case 'reaction':
      case 'affection':
        reaction(p, id, t, name === 'reaction' ? reactions : greetings);
        break;
      case 'signature':
        signatures[id](p, t, u);
        break;
      case 'stretch':
        p.reach = 0.82 + 0.13 * sin(k);
        p.bow = 0.23;
        p.tail = 0.74 * cos(k);
        p.tilt = 0.1;
        break;
      case 'voice':
        p.open = max(pulse(t, 0.26, 0.12), pulse(t, 0.62, 0.1));
        p.nod = p.open * 3;
        p.tilt = -0.125 * u;
        p.accent = pulse(t, 0.36, 0.11);
        p.ear = 0.3 * vibe;
        p.lean = p.open * 0.085;
        // Vary the breath, articulation and follow-through of each call.
        if (id === 'capybara') {
          p.twist = 0.16 * u;
          p.nod += 1.56 * u;
          p.ear = 0.54 * p.open;
        } else if (id === 'panda') {
          p.sit = 0.69 * u;
          p.belly = 0.39 * u;
          p.smile = windowAt(t, 0.481, 0.61, 0.742, 0.894);
          p.tilt = 0.118 * u;
          p.open = windowAt(t, 0.085, 0.235, 0.458, 0.756);
        } else if (id === 'redpanda') {
          p.liftR = 0.62 * u;
          p.tilt = 0.172 * sin(k) * u;
          p.wink = -windowAt(t, 0.052, 0.212, 0.367, 0.497);
          p.blush = 0.62 * u;
        } else if (id === 'beaver') {
          p.sit = 0.84 * u;
          p.hideL = 0.73 * windowAt(t, 0.201, 0.442, 0.713, 0.883);
          p.flick = 0.53 * p.open;
          p.smile = windowAt(t, 0.419, 0.564, 0.73, 0.9);
        } else if (id === 'rabbit') {
          p.listen = 0.72 * sin(k * 2) * u;
          p.lookX = 0.62 * sin(k) * u;
          p.wink = windowAt(t, 0.514, 0.602, 0.751, 0.869);
          p.blush = 0.69 * u;
          p.twist = 0.215 * u;
        } else if (id === 'hamster') {
          p.open = max(pulse(t, 0.174, 0.069), pulse(t, 0.39, 0.071), pulse(t, 0.658, 0.095));
          p.puff = 0.695 * u;
          p.pinch = 0.9 * pulse(t, 0.395, 0.064);
          p.nod = 2.31 * p.open;
          p.bob = 2.49 * p.open;
        } else if (id === 'teddy') {
          p.bow = 0.96 * u;
          p.tail = 0.83 * sin(k * 4);
          p.ear = 0.58 * sin(k * 2) * u;
          p.root.y = 5.4 * pulse(t, 0.64, 0.084);
        } else if (id === 'pig') {
          p.flare = p.open;
          p.grump = windowAt(t, 0.135, 0.312, 0.756, 0.951);
          p.ear = 0.46 * sin(k * 2) * u;
          p.tilt = 0.23 * u;
        } else if (id === 'duck') {
          p.grump = 0.53 * windowAt(t, 0.414, 0.557, 0.683, 0.941);
          p.flap = 0.87 * p.open;
          p.twist = 0.314 * sin(k) * u;
          p.nod = 4.5 * p.open;
        } else if (id === 'chick') {
          p.open = max(pulse(t, 0.167, 0.061), pulse(t, 0.38, 0.08), pulse(t, 0.674, 0.093));
          p.nod = 3.2 * p.open;
          p.flap = 0.33 * p.open;
          p.flare = 0.83 * p.open;
          p.root.y = 6.32 * pulse(t, 0.72, 0.118);
          p.smile = windowAt(t, 0.504, 0.603, 0.777, 0.927);
        }
        break;
      case 'roll': {
        // Set the chin first, let the shoulders take the weight, then unfold
        // on the last quarter. Positive local pitch always carries the crown
        // toward the nose, independently of both yaw and wheel polarity.
        const load = pulse(t, 0.115, 0.061) * u;
        const land = pulse(t, 0.873, 0.051) * u;
        const rebound = pulse(t, 0.934, 0.04) * u;
        p.root.pitch = angleAt(t);
        p.curl = windowAt(t, 0, packed, landing, upright);
        p.tail = 0;
        p.root.y =
          (id === 'rabbit' ? 4.8 : 2.24) * sin(PI * limit((t - packed) / (landing - packed))) ** 2 +
          3.75 * rebound;
        p.squash = 0.67 * load + 0.79 * land - 0.49 * rebound + 0.11 * p.curl;
        p.bob = -3.62 * load - 3.48 * land;
        p.nod = -2.04 * load + 2.68 * rebound;
        p.lean = -0.29 * load + 0.084 * rebound;
        // A character can be recognized even when all four feet are folded.
        // Use the same closed loop as the back so long rolls keep the face
        // consistent across the seam. The eyes reopen on the landing beat.
        const hold = windowAt(t, 0.123, 0.218, landing, 0.883);
        const peek = windowAt(t, 0.796, 0.884, 0.949, 1);
        const smile = windowAt(t, 0.147, 0.212, landing, 0.847);
        p.blink = windowAt(t, 0.061, 0.175, landing, 0.84);
        p.smile = smile;
        p.ear = -0.14 * load + 0.27 * rebound;
        switch (id) {
          case 'capybara':
            p.blink = hold;
            p.smile = 0;
            p.open = 0.68 * peek;
            p.blush = 0.76 * peek;
            break;
          case 'panda':
            p.open = 0.68 * hold;
            p.blush = 0.82 * hold;
            p.tilt = -0.073 * peek;
            p.startle = 0.46 * rebound;
            break;
          case 'redpanda':
            p.pinch = 0.85 * hold;
            p.open = 0.87 * hold + 0.41 * peek;
            p.ear += 0.14 * peek;
            p.wagX = 0.97 * peek;
            p.tilt = 0.108 * peek;
            break;
          case 'beaver':
            p.smile = 0;
            p.blink *= 1 - hold;
            p.wink = -hold;
            p.blush = 0.57 * hold;
            p.tilt = -0.084 * hold;
            p.chew = 0.46 * peek;
            break;
          case 'rabbit':
            p.smile = 0;
            p.blink *= 1 - hold;
            p.open = 0.82 * hold + 0.31 * peek;
            p.listen = 0.44 * peek;
            p.ear += 0.21 * rebound;
            p.tilt = 0.074 * peek;
            break;
          case 'hamster':
            p.puff = 0.77 * p.curl + 0.24 * peek;
            p.joy = 0.93 * hold;
            p.open = 0.35 * hold;
            p.startle = 0.52 * peek;
            break;
          case 'teddy':
            p.open = 0.89 * hold + 0.58 * peek;
            p.tilt = 0.16 * peek;
            p.wagX = -0.96 * peek;
            p.listen = 0.64 * peek;
            break;
          case 'pig':
            p.puff = 0.52 * p.curl;
            p.smile = 0;
            p.blink *= 1 - hold;
            p.grump = 0.86 * hold;
            p.tilt = -0.11 * hold;
            p.blush = 0.83 * peek;
            p.ear -= 0.38 * peek;
            break;
          case 'duck':
            p.smile = 0;
            p.flat = hold;
            p.open = 0.51 * hold + 0.63 * peek;
            p.flap = 0.34 * peek;
            p.twist = -0.19 * peek;
            break;
          case 'chick':
            p.joy = hold;
            p.open = 0.8 * hold + 0.38 * peek;
            p.flap = 0.65 * peek;
            p.flare = 0.63 * peek;
            p.startle = 0.67 * peek;
            break;
        }
        break;
      }
    }
    tailBeat(p, name, id, t, k, loop);
    return p;
  }
  const clips = {},
    specs = [
      ['idle', '待机', 4, 32, 1],
      ['walk', '行走', 0.7, 16, 1],
      ['run', '奔跑', 0.43, 12, 1],
      ['sit', '坐下', 4, 32, 1],
      ['loading', '等待', 3.2, 32, 1],
      ['lieDown', '趴下', 1.48, 32],
      ['sleep', '睡觉', 3.6, 32, 1],
      ['wake', '睡醒', 1.3, 42],
      ['pawLeft', '左爪', 0.42, 16],
      ['pawRight', '右爪', 0.42, 16],
      ['pawBoth', '双爪', 0.52, 20],
      ['spinFall', '转圈摔倒', 2.68, 48],
      ['signature', '招牌动作', 3.08, 40],
      ['reaction', '小剧场', 3.2, 56],
      ['affection', '撒娇', 2.64, 48],
      ['stretch', '拖动', 1.45, 24, 1],
      ['voice', '叫声', 1.1, 28],
      ['roll', '团身前滚翻', 0.78, 24, 1],
    ];
  for (const [name, label, duration, frames, loop] of specs)
    clips[name] = {
      frames,
      loop: !!loop,
      get label() {
        const id = PawRig.animal,
          animal = data[id];
        if (name === 'signature') return animal.signature;
        if (name === 'reaction' || name === 'affection') return animal[name];
        if (name === 'voice') return animal.voice;
        return label.replace('爪', animal.limbNoun);
      },
      get duration() {
        return name === 'walk' || name === 'run' ? data[PawRig.animal][name] : duration;
      },
      pose: (t, id) => pose(name, t, id),
    };
  // Additive motion only. The caller owns eligibility and the envelope,
  // so saved clips and the cursor never acquire a second animation clock.
  function dance(p, id, beat, phase) {
    p.beat = limit(beat);
    const power = p.beat;
    const sway = power * sin(phase);
    p.nod -= 3.1 * power;
    p.bob -= 1.09 * power;
    p.tilt += 0.19 * sway;
    p.slide += 2.67 * sway;
    p.ear += 0.34 * power;
    p.tail += 0.41 * sway;
    p.wagX = lerp(p.wagX, sin(2 * phase), 0.66 * power);
    p.wagY = lerp(p.wagY, cos(2 * phase), 0.66 * power);
    if (id === 'duck' || id === 'chick') p.flap += 0.36 * power;
    else {
      p.liftL += 0.21 * max(0, -sway);
      p.liftR += 0.21 * max(0, sway);
    }
  }
  window.PawClips = {
    clips,
    dance,
    names: Object.keys(clips),
    mix: blend,
    rollTrack,
    presenter,
    get animal() {
      return PawRig.coat;
    },
    set animal(id) {
      PawRig.coat = id;
    },
  };
  // The desktop cursor, native stage and playground share one roll clock.
  // Join only while the back is round. A tick after unfolding has started
  // requests a new takeoff rather than rewinding the current revolution.
  function rollTrack(extraTurns = 0) {
    let phase = 0,
      joined = false,
      again = false,
      until = -Infinity;
    const duration = clips.roll.duration;
    return {
      push(now) {
        until = now + 210;
        if (!joined && phase >= landing) again = true;
      },
      advance(dt, now, stop = false) {
        if (stop) {
          until = -Infinity;
          again = false;
          extraTurns = 0;
        }
        let next = phase + dt / duration;
        if (!joined && phase < landing && next >= landing && (now < until || extraTurns > 0)) {
          joined = true;
          if (extraTurns > 0) extraTurns--;
        }
        if (joined && next >= packed + revolution) {
          next -= revolution;
          joined = false;
        }
        if (next >= 1 && again) {
          next -= 1;
          again = false;
        }
        phase = next;
      },
      get seconds() {
        return phase * duration;
      },
      get continuing() { return joined; },
      get canExit() {
        return !joined && phase >= 0.89;
      },
      get tucked() {
        return joined || (phase > takeoff && phase < 0.89);
      },
      get done() {
        return phase >= 1;
      },
      pose() {
        const p = clips.roll.pose(joined ? landing : phase);
        if (joined) p.root.pitch += (tau * (phase - landing)) / revolution;
        return p;
      },
    };
  }
  // Reuse the same joint interpolation in both large preview stages.
  // Changing the clip mid-gesture starts at the visible pose. Changing the
  // species or reopening the stage starts clean, with no unrelated pose.
  function presenter() {
    let visible = null,
      from = null,
      lastAt = -Infinity,
      changedAt = 0,
      token,
      lastId;
    return (key, t, angle, now, take, path) => {
      const id = PawRig.animal;
      if (lastId !== id || now - lastAt > 240) {
        visible = null;
        from = null;
      }
      if (take !== token) {
        from = visible;
        changedAt = now;
        token = take;
      }
      const target = path ? path.pose() : clips[key].pose(t, id);
      target.root.yaw += angle;
      const length = key.startsWith('paw') ? 70 : key === 'roll' ? 104 : 218;
      const f = smooth((now - changedAt) / length);
      if (f >= 1) from = null;
      visible = from ? blend(from, target, f) : target;
      lastId = id;
      lastAt = now;
      return visible;
    };
  }
  function blend(a, b, f) {
    const p = { ...b, root: { ...b.root } };
    for (const field in b) {
      if (field === 'root') continue;
      if (field === 'phase' && !(a.gait && b.gait)) {
        // Only the moving clip owns a step. Fading toward phase zero can
        // wrap a fast hamster's leg through the opposite half of its step.
        p.phase = b.gait ? b.phase : a.phase;
      } else if (field === 'phase' || field === 'clock') {
        const d = b[field] - a[field];
        p[field] = a[field] + atan2(sin(d), cos(d)) * f;
      } else p[field] = lerp(a[field], b[field], f);
    }
    for (const field in b.root) {
      let d = b.root[field] - a.root[field];
      if (field !== 'y') d = atan2(sin(d), cos(d));
      p.root[field] = a.root[field] + d * f;
    }
    return p;
  }
  // The idle clock belongs to the last real pointer sample. A walk never
  // writes to that sample and cannot wake itself by increasing its distance.
  const rhythms = {
    calm:   { sit: 1.5, roam: Infinity, lie: 14, doze: 4, pause: 6 },
    normal: { sit: 2.5, roam: 12, lie: 30, doze: 5, pause: 3.6 },
    lively: { sit: 3, roam: 8, lie: 42, doze: 6, pause: 2.2 },
  };
  function routine(style) {
    const hour = new Date().getHours();
    const night = hour >= 23 || hour < 5;
    const tempo = rhythms[style];
    const lie = tempo.lie * (night ? 0.62 : 1);
    const sleep = lie + tempo.doze;
    const gap = () => tempo.pause * (1 + Math.random() * 0.5) * (night ? 1.4 : 1);
    let next = tempo.sit + gap() * 0.46, beat = null, trip = null;
    let outing = night ? Infinity : tempo.roam, dream = sleep + 20 + Math.random() * 15;
    let walks = 0;
    function wander(t, home, w, h, k) {
      // Choose a direction with room for the animal, including the long ears.
      const theta = tau * Math.random(), radius = 28 + Math.random() * 40;
      for (let i = 0; i < 12; i++) {
        const a = theta + i * tau / 12, dx = radius * cos(a), dy = radius * sin(a);
        const x = home.x + dx, y = home.y + dy;
        if (x < 48 * k || x > w - 48 * k || y < 113 * k || y > h - 18 * k) continue;
        const leg = max(1.06, radius / (style === 'lively' ? 39 : 31));
        return { ...home, dx, dy, leg, at: t, pause: 1.4 + Math.random() };
      }
      return null;
    }
    function plan(t, home, w, h, k) {
      if (t >= sleep) {
        if (t >= dream) {
          beat = { kind: 'dream', at: t, side: Math.random() < 0.5 ? -1 : 1 };
          dream = t + 20 + Math.random() * 15;
        }
        return { id: 'sleep' };
      }
      if (t >= lie) return { id: 'lieDown' };
      if (t < tempo.sit) return { id: 'idle' };
      if (!trip && t >= outing && t + 7 < lie) {
        const walk = walks++ === 0 || Math.random() < 0.68;
        trip = walk ? wander(t, home, w, h, k) : null;
        if (!trip) trip = { at: t, id: style === 'lively' && Math.random() < 0.52 ? 'signature' : 'stretch' };
        beat = null;
      }
      if (trip) {
        const u = t - trip.at, { id, leg, pause, dx, dy } = trip;
        if (id) {
          if (u < clips[id].duration) return { id, solo: true };
        } else if (u < 2 * leg + pause) {
          const back = u >= leg + pause, stop = !back && u >= leg;
          const amount = stop ? 1 : back ? 1 - smooth((u - leg - pause) / leg) : smooth(u / leg);
          return {
            id: stop ? 'idle' : 'walk', x: trip.x + dx * amount, y: trip.y + dy * amount,
            heading: atan2(dx, dy / 0.74) + (back ? PI : 0),
            glance: stop ? sin(PI * (u - leg) / pause) : 0,
          };
        }
        trip = null;
        outing = t + (style === 'lively' ? 1.2 : 3.5) + Math.random() * 1.7;
        next = t + 0.7;
      }
      if (t >= next) {
        beat = { kind: Math.floor(Math.random() * 4), at: t, side: Math.random() < 0.5 ? -1 : 1 };
        next = t + gap();
      }
      return { id: 'sit' };
    }
    function animate(p, t, move, dx, dy) {
      if (move.solo || move.id === 'walk') return;
      if (move.id === 'lieDown') {
        // The authored settling clip normally closes both eyes at its end.
        p.blink = max(pulse(t, lie + 1.8, 0.1), range(t, sleep - 0.74, sleep));
        p.lookX = 0.58 * sin((t - lie) * 1.9);
        p.ear += 0.22 * pulse(t, lie + 2.5, 0.22);
        return;
      }
      const u = t - (beat?.at ?? -10);
      if (move.id === 'sleep') {
        if (beat?.kind === 'dream' && u < 2.6) {
          const roll = windowAt(u, 0, 0.93, 1.44, 2.6);
          p.root.roll += beat.side * 0.073 * roll;
          p.ear += 0.41 * sin(u * 17) * roll;
          p.snore -= 0.78 * roll;
          p.bob += 1.06 * roll;
        }
        return;
      }
      const focus = range(t, 0.2, 1.13);
      p.lookX += focus * (0.51 * dx / max(7, abs(dx)) + 0.16 * sin(t * 1.8));
      p.lookY -= focus * (0.42 * dy / max(12, abs(dy)) + 0.11 * cos(t * 2.3));
      if (move.glance) {
        p.twist += move.glance * 0.34;
        p.listen += move.glance * 0.6;
      }
      if (u < 0 || u > 1.76) return;
      const f = windowAt(u, 0, 0.5, 1.08, 1.76), side = beat.side;
      switch (beat.kind) {
        case 0: p.tilt += side * 0.17 * f; p.twist += side * 0.22 * f; break;
        case 1: p.listen += side * 0.62 * f; p.ear += 0.32 * sin(14 * u) * f; break;
        case 2: p.smile = 0.96 * f; p.blush = 0.48 * f; p.nod += 1.3 * f; break;
        case 3:
          p.squeeze += 0.35 * f * cos(u * 14);
          p.slide += 1.2 * f * sin(u * 14);
          if (PawRig.animal === 'beaver') p.wash = 0.55 * f;
          if (PawRig.animal === 'hamster') p.chew = f * abs(sin(u * 10));
          break;
      }
    }
    return { plan, animate, get away() { return !!trip && !trip.id; } };
  }

  window.PawController = {
    create({ x = 0, y = 0, scale = 1, heading = -0.55, idleStyle = 'normal', deterministic = false } = {}) {
      let tx = x,
        ty = y,
        width = Infinity,
        height = Infinity,
        state = 'idle',
        yaw = heading,
        tailYaw = 0;
      let lastMove = -9999,
        lastTime = 0,
        still = 0,
        speed = 0,
        elapsed = 0,
        fixed = false,
        loading = false,
        drag = false;
      let stepOffset = 0,
        previous = null,
        visual = null,
        blendTime = 0.16,
        lastHit = '',
        rollYaw = 0,
        roll = null,
        queued = null,
        heldUntil = 0;
      let turns = [],
        axisX = 1,
        axisY = 0,
        leg = 0,
        cooldown = 0,
        lastDelta = 99;
      let hitTarget = null, hitYaw = 0;
      let schedule = null, idle = null, placed = null, touch = null, stroked = -Infinity;
      const styleOf = (s) => Object.hasOwn(rhythms, s) ? s : 'normal';
      idleStyle = styleOf(idleStyle);
      function interrupt() {
        schedule = idle = touch = null;
        still = 0;
        stroked = -Infinity;
      }
      // Track each axis independently so the initial climb from the feet
      // to the head does not determine the direction of every later pass.
      function pass(track, value, now) {
        if (!track) return { origin: value, peak: value, at: now, count: 0 };
        const span = track.peak - track.origin;
        if (abs(span) < 3 || (value - track.peak) * span > 0) {
          track.peak = value;
        } else if ((track.peak - value) * Math.sign(span) >= 3) {
          const ms = now - track.at, width = abs(span);
          const slow = width >= 7 && width <= 43 && ms >= 62 && ms < 900 && width <= ms * 0.25;
          track.count = slow ? track.count + 1 : 0;
          track.origin = track.peak;
          track.peak = value;
          track.at = now;
        }
        return track;
      }
      // Anchor the gesture to the last resting silhouette, including any
      // shift imposed by the screen edge. Never feed the moving gaze back
      // into the angle integrator or into the OS hotspot.
      function affection(nx, ny, now, len, dt) {
        if (deterministic || fixed || loading || drag || now < cooldown || schedule?.away) return false;
        if (!touch && still >= 0.42 && (state === 'idle' || state === 'sit')) {
          const k = max(0.55, placed?.scale ?? scale);
          touch = {
            x: placed?.x ?? x, y: (placed?.y ?? y) - 35 * k, k, start: now, last: now,
            restX: x, restY: y, seated: state === 'sit',
            angle: null, arc: 0, reversals: 0, horizontal: null, vertical: null,
          };
        }
        const g = touch;
        if (!g) return false;
        const dx = (nx - g.x) / g.k, dy = (ny - g.y) / g.k, r = hypot(dx, dy);
        if (now - g.last > 340 || now - g.start > 5100 || r > 112 || len > 85 * g.k) {
          touch = null;
          return false;
        }
        g.last = now;
        // Use signed, unwrapped angles. A straight sweep across the centre
        // or a reversal on the same arc must not add a whole revolution.
        if (r >= 19) {
          const angle = atan2(dy, dx);
          if (g.angle !== null) {
            const step = atan2(sin(angle - g.angle), cos(angle - g.angle));
            g.arc = abs(step) > 1.22 ? 0 : g.arc + step;
          }
          g.angle = angle;
        } else {
          g.arc = 0;
          g.angle = null;
        }
        if (abs(g.arc) >= 1.84 * tau && now - g.start > 430) {
          touch = null;
          cooldown = now + 2300;
          start('spinFall', true);
          emit('gesture', 'circle');
          return true;
        }
        if (abs(dx) < 31 && abs(dy) < 37 && abs(g.arc) < PI && (dt > 190 || len / g.k < 5 + 0.32 * dt)) {
          g.horizontal = pass(g.horizontal, dx, now);
          g.vertical = pass(g.vertical, dy, now);
          g.reversals = max(g.horizontal.count, g.vertical.count);
          if (g.reversals >= 3) {
            stroked = now;
            cooldown = now + 1650;
            touch = null;
            emit('gesture', 'stroke');
            return true;
          }
        } else {
          g.horizontal = g.vertical = null;
          g.reversals = 0;
        }
        return false;
      }
      const events = { gesture: new Set(), combo: new Set(), hit: new Set(), voice: new Set(), state: new Set() };
      function emit(type, info) {
        for (const cb of events[type]) cb(info);
      }
      function start(id, manual = false, target = null) {
        if (!clips[id]) return;
        const prev = state;
        if (prev === 'roll' && id !== 'roll' && fixed && roll.tucked) {
          // Let a curled animal land before reaching for a prop or a click.
          // Only the latest gesture is relevant. OS input is never delayed.
          queued = { id, manual, target };
          return;
        }
        hitTarget = target;
        if (target) hitYaw = target.yaw;
        state = id;
        roll = id === 'roll' ? rollTrack() : null;
        queued = null;
        if (id === 'roll') {
          rollYaw = yaw;
          if (prev !== 'walk' && prev !== 'run' && Math.abs(sin(yaw)) < 0.75)
            rollYaw += (sin(yaw) > 0 ? 1 : -1) * (cos(yaw) >= 0 ? 1 : -1) * (0.82 - Math.asin(abs(sin(yaw))));
        }
        // Walking and running share a step phase even while speed changes.
        stepOffset =
          (id === 'walk' || id === 'run') && (prev === 'walk' || prev === 'run')
            ? (stepOffset + elapsed / clips[prev].duration) % 1
            : 0;
        previous = visual;
        fixed = manual;
        elapsed = 0;
        blendTime =
          id === 'roll'
            ? ['reaction', 'signature', 'affection', 'spinFall', 'sleep'].includes(prev)
              ? 0.197
              : 0.138
            : id.startsWith('paw')
              ? ['reaction', 'signature', 'affection', 'spinFall', 'sleep'].includes(prev)
                ? 0.149
                : 0.083
              : id === 'sit' || prev === 'sit'
                ? 0.294
                : (id === 'run' || id === 'walk') && (prev === 'walk' || prev === 'run')
                  ? 0.105
                  : 0.184;
        if (id === 'voice') emit('voice', { loud: 1 });
        if (id.startsWith('paw')) lastHit = { pawLeft: 'left', pawRight: 'right', pawBoth: 'both' }[id];
        else lastHit = '';
        emit('state', { state, prev, autonomous: !!idle?.solo });
      }
      function move(nx, ny, now = lastTime) {
        if (!isFinite(nx + ny)) return;
        const dx = nx - tx,
          dy = ny - ty,
          len = hypot(dx, dy);
        if (len < 0.02) return;
        const dt = max(4, now - lastMove),
          rate = (len * 1000) / dt;
        const pleased = affection(nx, ny, now, len, dt);
        schedule = idle = null;
        speed = dt > 190 ? min(1200, len * 24) : lerp(speed, rate, 0.61);
        if (dt > 310 || pleased) {
          turns = [];
          leg = 0;
        }
        const vx = dx / len,
          vy = dy / len;
        if (axisX * vx + axisY * vy < -0.54 && leg >= 8) {
          turns.push({ at: now, len: leg });
          leg = 0;
          turns = turns.filter((a) => now - a.at < 1650).slice(-6);
          if (now > cooldown && turns.length >= 3 && !touch?.reversals) {
            const hot = turns.slice(-3).every((item) => item.len >= 48 && now - item.at < 810);
            if (hot || now - turns.at(-3).at >= 200) {
              touch = null;
              start(hot ? 'spinFall' : 'signature', true);
              cooldown = now + 1800;
              turns = [];
            }
          }
        }
        axisX = vx;
        axisY = vy;
        leg += len;
        lastMove = now;
        tx = nx;
        ty = ny;
        still = 0;
        lastDelta = len;
        if (state === 'sleep' || state === 'lieDown') start('wake', true);
        else if (fixed && ['idle', 'sit', 'walk', 'run', 'loading', 'stretch'].includes(state)) fixed = false;
      }
      return {
        on(type, fn) {
          events[type].add(fn);
          return () => events[type].delete(fn);
        },
        pointerMove: move,
        setPlacement(anchor) {
          placed = { x: anchor.x, y: anchor.y, scale: anchor.scale };
        },
        setIdleStyle(style) {
          const next = styleOf(style);
          if (next !== idleStyle) {
            idleStyle = next;
            interrupt();
          }
        },
        pointerLeave() {
          interrupt();
          speed = 0;
          leg = 0;
          turns = [];
        },
        setScale(k) {
          if (k > 0) scale = k;
        },
        setBounds(w, h) {
          width = w;
          height = h;
        },
        setLoading(b) {
          if (b !== loading) interrupt();
          loading = b;
        },
        grab() {
          interrupt();
          drag = true;
          start('stretch');
          return true;
        },
        drop() {
          if (queued?.id === 'stretch') queued = null;
          drag = false;
          still = 0;
        },
        press(side, nx, ny, t) {
          if (!isFinite(nx + ny)) return;
          move(nx, ny, t);
          interrupt();
          const dx = nx - (placed?.x ?? x), dy = ny - (placed?.y ?? y);
          const angle = hypot(dx, dy) < 8 * scale
            ? yaw + (side === 'left' ? -0.27 : side === 'right' ? 0.27 : 0)
            : atan2(dx, dy / 0.74);
          // Keep the point with the queued attack even if a roll is still landing.
          const target = deterministic ? null : { x: nx, y: ny, yaw: angle };
          start({ left: 'pawLeft', right: 'pawRight', both: 'pawBoth' }[side] || 'pawBoth', true, target);
        },
        voice() {
          interrupt();
          start('voice', true);
        },
        scroll(dx, dy, now = lastTime) {
          if (!(dx || dy) || drag) return;
          interrupt();
          if (state !== 'roll') start('roll', true);
          queued = null;
          roll.push(now);
          still = 0;
        },
        trigger(id) {
          if (id === 'roll') return this.scroll(0, 1);
          interrupt();
          start(id, true);
        },
        get state() {
          return state;
        },
        update(delta, now = lastTime + 1000 * delta) {
          const dt = min(0.065, max(0.0001, delta));
          lastTime = now;
          if (now - lastMove > 58) speed *= exp(-dt * 25);
          if (touch && now - touch.last > 340) touch = null;
          const watching = touch && (touch.reversals > 0 || abs(touch.arc) > 1.35 ||
            (touch.horizontal && abs(tx - touch.x) < 28 * touch.k && abs(ty - touch.y) < 27 * touch.k));
          const purr = windowAt(now - stroked, 0, 170, 810, 1460);
          const holding = watching || (purr > 0 && hypot(tx - x, ty - y) < 79 * scale);
          const dist = hypot(tx - x, ty - y),
            chasing = !holding && !schedule?.away && (speed > 19 || dist > 18 * scale);
          const fast = speed > (state === 'run' ? 145 : 206) * scale || dist > 66 * scale;
          still = chasing || holding || (!deterministic && (drag || loading)) ? 0 : still + dt;
          if (chasing && lastDelta > 0.3) heldUntil = now + 135;
          const active = !holding && (chasing || now < heldUntil);
          const duration = clips[state].duration;
          if (roll && fixed) {
            const continued = roll.continuing;
            roll.advance(queued ? max(dt, min(0.027, dt * 1.39)) : dt, now, !!queued);
            if (!continued && roll.continuing) emit('combo');
            if (queued && roll.canExit) {
              const { id, manual, target } = queued;
              fixed = false;
              start(id, manual, target);
            } else if (roll.done) fixed = false;
          } else if (fixed && (elapsed + dt >= duration || (state === 'wake' && active && elapsed > 0.24)))
            fixed = false;
          idle = null;
          if (!fixed) {
            let desired;
            if (drag) desired = 'stretch';
            else if (loading) desired = 'loading';
            else if (active) desired = fast ? 'run' : 'walk';
            else if (deterministic)
              desired = still < 0.92 ? 'idle' : still < 2.32 ? 'sit' : still < 3.84 ? 'lieDown' : 'sleep';
            else if (holding) desired = touch?.seated || state === 'sit' ? 'sit' : 'idle';
            else {
              schedule ??= routine(idleStyle);
              idle = schedule.plan(still, { x, y }, width, height, scale);
              desired = idle.id;
            }
            if (desired !== state) start(desired);
          }
          const headingFollow = active && !['signature', 'reaction', 'affection', 'spinFall'].includes(state);
          const target = hitTarget ? hitYaw : idle?.heading ?? (holding ? -0.27 : headingFollow
            ? atan2(axisX, axisY / 0.74)
            : still > 0.35 || state === 'signature' || state === 'reaction' || state === 'affection'
              ? -0.27
              : yaw);
          const turn = atan2(sin(target - yaw), cos(target - yaw));
          if (state === 'roll') yaw = rollYaw;
          else yaw += turn * (1 - exp(-dt * (hitTarget ? 29 : headingFollow ? 19 : 5.8)));
          tailYaw = lerp(tailYaw, state === 'roll' ? 0 : turn, 1 - exp(-dt * 8.4));
          const reach = (active ? 13 : 8) * scale;
          const a = 1 - exp(-dt * (dist > 150 ? 26 : 18));
          if (hitTarget) {
            const t = (elapsed + dt) / clips[state].duration;
            const lock = 1 - range(t, 0.47, 0.83);
            const lunge = 5.2 * pulse(t, 0.44, 0.135);
            const lead = (PawRig.effective().body[2] * 0.62 + 15 - lunge) * scale;
            const approach = 1 - exp(-dt * (22 + 9 * lock));
            x += approach * (lerp(tx - sin(yaw) * reach, hitTarget.x - sin(yaw) * lead, lock) - x);
            y += approach * (lerp(ty - cos(yaw) * reach * 0.28,
              hitTarget.y + 8 * scale - cos(yaw) * lead * sin(PawRig.ELEVATION), lock) - y);
          } else if (idle?.x !== undefined) {
            x = idle.x;
            y = idle.y;
          } else if (watching) {
            x += a * (touch.restX - x);
            y += a * (touch.restY - y);
          } else if (!holding) {
            x += a * (tx - x - sin(yaw) * reach);
            y += a * (ty - y - cos(yaw) * reach * 0.28);
          }
          x = max(0, min(width, x));
          y = max(0, min(height, y));
          elapsed = roll ? roll.seconds : elapsed + dt;
          const clip = clips[state],
            pos = elapsed / clip.duration;
          if (lastHit && pos >= 0.43) {
            emit('hit', { side: lastHit, x: hitTarget?.x ?? tx, y: hitTarget?.y ?? ty, scale });
            lastHit = '';
          }
          let p = roll ? roll.pose() : clip.pose(clip.loop ? (pos + stepOffset) % 1 : min(pos, 1));
          if (hitTarget) {
            const dx = (hitTarget.x - x) / scale, dz = (hitTarget.y - y) / (scale * 0.74);
            const side = dx * cos(yaw) - dz * sin(yaw);
            const forward = dx * sin(yaw) + dz * cos(yaw);
            const focus = windowAt(pos, 0, 0.16, 0.51, 0.87);
            const reach = windowAt(pos, 0.09, 0.415, 0.47, 0.73);
            p.aimX = max(-1, min(1, side / 17)) * focus;
            p.aimY = max(-1, min(1, (forward - 12) / 22)) * focus;
            p.aimReach = reach;
            // Keep the active side identifiable through the follow-through.
            if (state !== 'pawRight') p.liftL = max(p.liftL, 0.09 * reach);
            if (state !== 'pawLeft') p.liftR = max(p.liftR, 0.09 * reach);
            p.lookX = p.aimX;
            p.lookY = -0.74 * focus + 0.23 * p.aimY;
            p.twist += 0.23 * p.aimX;
            p.nod -= 2.35 * reach;
            p.lean -= 0.12 * reach;
          }
          if (idle) schedule.animate(p, still, idle, (tx - x) / scale, (ty - y) / scale);
          if (watching) {
            const dx = (tx - touch.x) / touch.k, dy = (ty - touch.y) / touch.k;
            const r = max(22, hypot(dx, dy));
            p.lookX += dx / r;
            p.lookY -= dy / r;
            p.twist += 0.33 * dx / r;
            p.nod -= 2.1 * dy / r;
          }
          if (purr > 0 && holding) {
            p.smile = p.blush = purr;
            p.tilt += 0.13 * purr;
            p.squeeze += 0.22 * purr * sin(now * 0.031);
            p.ear += 0.3 * purr * sin(now * 0.015);
          }
          p.root.yaw += yaw;
          p.tail -= tailYaw * 0.36;
          if (previous && elapsed < blendTime) p = blend(previous, p, smooth(elapsed / blendTime));
          else previous = null;
          visual = p;
          return { pose: p, x, y, state, scale, hitTarget, away: hypot(tx - x, ty - y), hotspot: { x: tx, y: ty } };
        },
      };
    },
  };
  let audio,
    previousSound = 0;
  window.PawSound = {
    play(id, kind, level) {
      if (!level || !window.AudioContext || performance.now() - previousSound < 55) return;
      previousSound = performance.now();
      audio ??= new AudioContext();
      if (audio.state === 'suspended') audio.resume().catch(() => {});
      const [pitch, duration, count, wave = 'sine'] = data[id].call,
        voice = kind === 'voice',
        freq = voice
          ? pitch
          : { hit: 150, roll: 260, drag: 180, sleep: 210, special: 615, fall: 135 }[kind] || 280;
      const length = voice
        ? duration
        : kind === 'hit'
          ? 0.05
          : 0.135;
      const repeats = voice ? count : 1;
      for (let n = 0; n < repeats; n++) {
        const z = audio.currentTime + n * (length + 0.043),
          tone = audio.createOscillator(),
          vol = audio.createGain();
        tone.type = voice ? wave : 'sine';
        tone.frequency.setValueAtTime(freq, z);
        tone.frequency.exponentialRampToValueAtTime(freq * (voice ? 1.37 : 0.77), z + length * 0.29);
        tone.frequency.exponentialRampToValueAtTime(freq * (voice ? 0.82 : 0.46), z + length);
        vol.gain.setValueAtTime(0, z);
        vol.gain.linearRampToValueAtTime(0.14 * level, z + 0.009);
        vol.gain.exponentialRampToValueAtTime(0.0001, z + length);
        tone.connect(vol).connect(audio.destination);
        tone.start(z);
        tone.stop(z + length + 0.01);
      }
    },
  };
})();

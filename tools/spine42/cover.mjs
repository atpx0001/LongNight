import { createCoverRig } from '/client/dist/cover-rig.js';

// Draw destinations identify each cut in the source painting. The artwork,
// drawing order and animated world matrices come from the live client rig.
const cuts = new Map();
function bind(x, y, slot, parent, pivot, tip) {
  const joint = { bone: slot, parent, pivot, tip };
  cuts.set(`${x},${y}`, { slot, ...joint });
  return joint;
}

bind(827, 471, 'medic-torso', 'root', [892, 597], [913, 478]);
bind(769, 484, 'medic-pack', 'medic-torso', [845, 533], [806, 593]);
bind(856, 421, 'medic-head', 'medic-torso', [913, 478], [913, 425]);
bind(834, 496, 'medic-upper-arm', 'medic-torso', [871, 510], [885, 577]);
bind(851, 561, 'medic-forearm', 'medic-upper-arm', [885, 577], [870, 655]);
bind(941, 510, 'medic-far-arm', 'medic-torso', [939, 517], [969, 556]);
bind(899, 544, 'medic-far-forearm', 'medic-far-arm', [969, 556], [925, 570]);

bind(1044, 448, 'engineer-torso', 'root', [1115, 572], [1126, 473]);
bind(1073, 409, 'engineer-head', 'engineer-torso', [1126, 473], [1126, 411]);
bind(1031, 401, 'engineer-hair', 'engineer-head', [1077, 422], [1040, 436]);
bind(1005, 463, 'engineer-left-arm', 'engineer-torso', [1054, 479], [1028, 558]);
bind(1028, 546, 'engineer-left-forearm', 'engineer-left-arm', [1028, 558], [1085, 586]);
bind(1160, 462, 'engineer-right-arm', 'engineer-torso', [1181, 486], [1195, 573]);
bind(1138, 566, 'engineer-right-forearm', 'engineer-right-arm', [1195, 573], [1169, 620]);

const torso = bind(1363, 424, 'commander-torso', 'root', [1422, 537], [1424, 422]);
bind(1375, 357, 'commander-head', 'commander-torso', [1424, 422], [1424, 367]);
bind(1335, 451, 'commander-left-arm', 'commander-torso', [1379, 465], [1354, 544]);
bind(1340, 545, 'commander-left-forearm', 'commander-left-arm', [1354, 544], [1363, 599]);
const arm = bind(1452, 460, 'commander-right-arm', 'commander-torso', [1457, 464], [1490, 507]);
bind(1474, 467, 'commander-right-forearm', 'commander-right-arm', [1490, 507], [1484, 470]);
bind(1464, 390, 'commander-radio', 'commander-right-forearm', [1484, 470], [1497, 394]);
cuts.set('1367,421', { slot: 'commander-collar', ...torso });
cuts.set('1473,498', { slot: 'commander-elbow', ...arm });

// Each scarf strip inherits the preceding strip's joint. Keep the original
// overlapping crops, including the unequal widths at the free ends.
for (const low of [false, true]) {
  let parent = 'commander-torso';
  const dx = low ? 24 : 25, dy = low ? 24 : 9;
  for (let i = 0; i < 4; i++) {
    const x = 1370 - i * dx, y = (low ? 446 : 445) + i * dy;
    const left = i === 3 ? (low ? 1271 : 1267) : x - dx - 2;
    const slot = `scarf-${low ? 'lower' : 'upper'}-${i + 1}`;
    bind(left, low ? 441 : 438, slot, parent, [x, y], [x - dx, y + dy]);
    parent = slot;
  }
}

const details = {
  'medic-head': 'medic-eyes',
  'engineer-head': 'engineer-eyes',
  'commander-head': 'commander-eyes',
  'commander-radio': 'commander-led',
};

export async function cover() {
  const art = new Image();
  art.src = '/art/v3/menu/garage-night.png';
  await art.decode();
  const draw = createCoverRig(art);
  const images = new Map();
  function bitmap(key, width, height, paint) {
    if (!images.has(key)) {
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ink = canvas.getContext('2d');
      ink.imageSmoothingEnabled = false;
      paint(ink);
      images.set(key, canvas);
    }
    return images.get(key);
  }

  // Use native save/restore and transforms on a private canvas. No global
  // hooks, and no flattening the pose into a full-frame texture.
  const pose = document.createElement('canvas').getContext('2d');
  function sample(t) {
    const parts = [];
    const marks = [];
    const seen = new Set();
    draw({
      save() { pose.save(); },
      transform(...args) { pose.transform(...args); },
      drawImage(source, ...args) {
        const matrix = pose.getTransform();
        const crop = args.length === 8;
        const rect = crop ? args.slice(4) : [...args, source.width, source.height];
        const [x, y] = rect;
        if (!parts.length) {
          const key = 'garage-night';
          const image = bitmap(key, art.naturalWidth, art.naturalHeight, ink => {
            ink.drawImage(art, 0, 0);
            ink.drawImage(source, x, y);
          });
          parts.push({ slot: key, bone: 'root', key, image, matrix, rect: [0, 0, image.width, image.height] });
          return;
        }
        const joint = cuts.get(`${x},${y}`);
        if (!joint) throw new Error(`Unmapped cover cut at ${x},${y}`);
        const key = joint.slot;
        if (seen.has(key)) throw new Error(`Duplicate cover slot: ${key}`);
        seen.add(key);
        const image = crop ? bitmap(key, args[2], args[3], ink => {
          ink.drawImage(source, ...args.slice(0, 4), 0, 0, args[2], args[3]);
        }) : source;
        parts.push({ ...joint, key, image, rect, matrix });
      },
      fillRect(x, y, w, h) {
        marks.push({ x, y, w, h, color: this.fillStyle });
      },
      restore() {
        // Each group of painted marks is scoped to its own head or wrist
        // transform. The client determines exactly when the slot is present.
        if (marks.length) {
          const owner = parts.at(-1);
          const slot = details[owner.slot];
          if (!slot) throw new Error(`Unmapped details after ${owner.slot}`);
          const x = Math.min(...marks.map(m => m.x));
          const y = Math.min(...marks.map(m => m.y));
          const w = Math.max(...marks.map(m => m.x + m.w)) - x;
          const h = Math.max(...marks.map(m => m.y + m.h)) - y;
          const key = slot.endsWith('-eyes') ? `${slot}-${h}` : slot;
          const image = bitmap(key, w, h, ink => {
            for (const m of marks) {
              ink.fillStyle = m.color;
              ink.fillRect(m.x - x, m.y - y, m.w, m.h);
            }
          });
          parts.push({ ...owner, slot, key, image, rect: [x, y, w, h], matrix: pose.getTransform() });
          marks.length = 0;
        }
        pose.restore();
      },
    }, t);
    if (seen.size !== cuts.size) {
      throw new Error('Incomplete cover rig');
    }
    return parts;
  }
  return { origin: [art.naturalWidth / 2, art.naturalHeight], clips: [{ name: 'lobby', duration: 10, fps: 30, sample }] };
}

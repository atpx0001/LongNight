import { activeSurface } from "./lighting.js";
import { stepLength } from "./locomotion.js";
import { spineHeadroom } from "./actor-art.js";
import { poseColumn, strideDuration, type ActorAnimations } from "./animation.js";
import { classColor } from "./protocol.js";
import { statRows } from "./squad-view.js";
import { element, portraitOrder, setPortrait, text } from "./view.js";
import { loadPreview } from "./street-preview.js";

// [action, facing row, cycles, ticks per pose]. Missing actions are skipped.
const reviewSequence = [
  ["walk", 0, 2, 1], ["walk", 1, 2, 1], ["idle", 0, 1, 3],
  ["fire", 0, 2, 1], ["support", 0, 1, 2], ["windup", 0, 1, 2],
  ["swipe", 0, 1, 2], ["charge", 0, 1, 1], ["slam", 0, 1, 1],
  ["hit", 0, 1, 1], ["downed", 0, 1, 2], ["idle", 0, 1, 3],
] as const;

interface PreviewClip {
  period: number;
  repeats: number;
  draw(phase: number, elapsed: number): void;
}

export function setupGallery(art: ActorAnimations): void {
  const dialog = element<HTMLDialogElement>("field-guide");
  const grid = element("guide-roster");
  const trigger = element<HTMLButtonElement>("guide-button");
  const close = element<HTMLButtonElement>("guide-close");
  const toggle = element<HTMLButtonElement>("guide-play");
  const portrait = element("guide-figure");
  const motion = element<HTMLCanvasElement>("guide-motion");
  const [width, height] = art.layout.cell;
  const [anchorX, anchorY] = art.layout.anchor;
  const padding = art.version === "v4" ? spineHeadroom : 0;
  motion.width = width;
  motion.height = height + padding;
  // Feet stand where the illustration's do. The cell has room below them.
  motion.style.translate = "0 " + (height - anchorY) / motion.height * 100 + "%";
  const context = motion.getContext("2d")!;
  context.imageSmoothingEnabled = false;
  let timer = 0;
  let start = 0;
  let skin = "";
  let playing = false;
  let selection = 0;
  let playlist: PreviewClip[] = [];
  let duration = 0;

  function previewClips(): PreviewClip[] {
    const clips: PreviewClip[] = [];
    for (const [action, row, repeats, hold] of reviewSequence) {
      if (art.version === "v4") {
        const frame = art.spineFrame(skin, action, row === 1);
        if (!frame) continue;
        if (action === "walk" && !skin.startsWith("zombie_")) {
          frame.gait = { dx: -1, dy: 0, speed: 240, phase: 0, weight: 1, scale: art.layout.scale };
        }
        const period = frame.gait ? stepLength(frame.gait.speed) * 1000 / frame.gait.speed
          : Math.max(frame.clip.duration * 1000, hold * 240);
        clips.push({
          period, repeats,
          draw(phase, elapsed) {
            frame.phase = phase;
            if (frame.gait) {
              frame.gait.phase = phase;
              frame.gait.idlePhase = (elapsed / (frame.actor.clip("idle", row === 1)!.duration * 1000)) % 1;
            }
            if (!activeSurface?.pose(context, frame, { x: 0, y: 0 }, anchorX, anchorY + padding, art.layout.scale, true)) {
              frame.actor.paint(context, frame, anchorX, anchorY + padding);
            }
          },
        });
        continue;
      }
      const image = art.sheet(skin, action);
      if (!image || image.naturalHeight < (row + 1) * height) continue;
      const columns = image.naturalWidth / width;
      clips.push({
        period: action === "walk" ? strideDuration(skin) : columns * hold * 120, repeats,
        draw(phase) {
          const column = poseColumn(action, phase, columns);
          context.drawImage(image, column * width, row * height, width, height, 0, 0, width, height);
        },
      });
    }
    return clips;
  }

  function drawMotion(now: number): void {
    timer = requestAnimationFrame(drawMotion);
    let elapsed = Math.max(0, now - start) % duration;
    for (const { period, repeats, draw } of playlist) {
      if (elapsed < period * repeats) {
        context.clearRect(0, 0, width, motion.height);
        draw(elapsed % period / period, elapsed);
        return;
      }
      elapsed -= period * repeats;
    }
  }

  function setPlaying(next: boolean): void {
    playing = next;
    const request = ++selection;
    cancelAnimationFrame(timer);
    timer = 0;
    motion.hidden = true;
    portrait.hidden = false;
    toggle.setAttribute("aria-pressed", String(playing));
    text(toggle, playing ? "看立绘" : "看动作");
    if (playing) void art.ready.then(() => {
      if (request !== selection) return;
      playlist = previewClips();
      duration = playlist.reduce((sum, clip) => sum + clip.period * clip.repeats, 0);
      if (!duration) {
        setPlaying(false);
        text(toggle, "动作暂不可用");
        return;
      }
      start = performance.now();
      drawMotion(start);
      motion.hidden = false;
      portrait.hidden = true;
    });
  }
  toggle.addEventListener("click", () => setPlaying(!playing));
  dialog.addEventListener("close", () => setPlaying(false));
  let selected = 0;
  let photos: HTMLButtonElement[] = [];

  trigger.addEventListener("click", async () => {
    if (photos.length === 0) {
      trigger.disabled = true;
      try {
        const data = await loadPreview();
        const actors = [...data.classes, ...data.enemies]
          .filter(item => portraitOrder.includes(item.id))
          .sort((a, b) => portraitOrder.indexOf(a.id) - portraitOrder.indexOf(b.id));
        const select = (index: number) => {
          selected = index;
          const actor = actors[index];
          const isEnemy = !("visionRange" in actor);
          skin = actor.id;
          setPortrait(portrait, skin, true);
          if (playing) setPlaying(true);
          else text(toggle, "看动作");
          dialog.style.setProperty("--role", isEnemy ? "#ff9575" : classColor(actor.id));
          text(element("guide-kind"), isEnemy ? "感染者" : "小队成员");
          text(element("guide-number"), String(index + 1).padStart(2, "0"));
          text(element("guide-name"), actor.name);
          text(element("guide-description"), actor.description);
          const peers = isEnemy ? data.enemies : data.classes;
          const stats: [string, number, number][] = [
            ["生命", actor.maxHp, Math.max(...peers.map(peer => peer.maxHp))],
            ["移速", actor.moveSpeed, Math.max(...peers.map(peer => peer.moveSpeed))],
          ];
          if ("visionRange" in actor) {
            stats.push(["视距", actor.visionRange, Math.max(...data.classes.map(peer => peer.visionRange))]);
          }
          statRows(element("guide-stats"), stats);
          photos.forEach((button, i) => button.setAttribute("aria-pressed", String(i === index)));
        };
        photos = actors.map((actor, i) => {
          const button = document.createElement("button");
          const face = document.createElement("span");
          const label = document.createElement("span");
          label.textContent = actor.name;
          face.className = "portrait";
          face.setAttribute("aria-hidden", "true");
          setPortrait(face, actor.id);
          button.type = "button";
          button.style.setProperty("--role", "visionRange" in actor ? classColor(actor.id) : "#ff9575");
          button.append(face, label);
          button.addEventListener("click", () => select(i));
          grid.append(button);
          return button;
        });
        const requested = new URLSearchParams(location.search).get("guide");
        select(Math.max(0, actors.findIndex(actor => actor.id === requested)));
      } catch {
        text(element("status"), "图鉴加载失败，请检查本地配置后重试。");
        return;
      } finally {
        trigger.disabled = false;
      }
    }
    dialog.showModal();
    photos[selected].focus({ preventScroll: true });
  });
  close.addEventListener("click", () => dialog.close());
  dialog.addEventListener("keydown", event => {
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 1, ArrowUp: -1 };
    const step = offsets[event.key];
    if (!step) return;
    event.preventDefault();
    const next = photos[(selected + step + photos.length) % photos.length];
    next.click();
    next.focus({ preventScroll: true });
  });
}

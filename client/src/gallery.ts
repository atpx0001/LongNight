import type { ActorAnimations } from "./animation.js";
import { classColor } from "./protocol.js";
import { element, portraitOrder, setPortrait, text } from "./view.js";
import { loadPreview } from "./street-preview.js";

// [action, facing row, cycles, ticks per pose]. Missing actions are skipped.
const reviewSequence = [
  ["walk", 0, 2, 1], ["walk", 1, 2, 1], ["idle", 0, 1, 3],
  ["fire", 0, 2, 1], ["support", 0, 1, 2], ["windup", 0, 1, 2],
  ["swipe", 0, 1, 2], ["charge", 0, 1, 1], ["slam", 0, 1, 1],
  ["hit", 0, 1, 1], ["idle", 0, 1, 3],
] as const;

export function setupGallery(art: Pick<ActorAnimations, "sheet" | "layout">): void {
  const dialog = element<HTMLDialogElement>("field-guide");
  const grid = element("guide-roster");
  const trigger = element<HTMLButtonElement>("guide-button");
  const close = element<HTMLButtonElement>("guide-close");
  const toggle = element<HTMLButtonElement>("guide-play");
  const portrait = element("guide-figure");
  const motion = element<HTMLCanvasElement>("guide-motion");
  const [width, height] = art.layout.cell;
  motion.width = width;
  motion.height = height;
  const context = motion.getContext("2d")!;
  let timer = 0;
  let tick = 0;
  let skin = "";

  // Reuse the battle sheets, holding the brief attack poses long enough to inspect.
  function drawMotion(): void {
    let frame = tick++;
    for (const [action, row, repeats, hold] of reviewSequence) {
      const image = art.sheet(skin, action);
      if (!image || image.naturalHeight < (row + 1) * height) continue;
      const columns = image.naturalWidth / width;
      const duration = repeats * columns * hold;
      if (frame >= duration) {
        frame -= duration;
        continue;
      }
      const col = Math.floor(frame / hold) % columns;
      context.clearRect(0, 0, width, height);
      context.drawImage(image, col * width, row * height, width, height, 0, 0, width, height);
      motion.hidden = false;
      portrait.hidden = true;
      return;
    }
    tick = 0;
  }

  function setPlaying(playing: boolean): void {
    window.clearInterval(timer);
    timer = 0;
    tick = 0;
    motion.hidden = true;
    portrait.hidden = false;
    toggle.setAttribute("aria-pressed", String(playing));
    text(toggle, playing ? "看立绘" : "看动作");
    if (playing) {
      drawMotion();
      timer = window.setInterval(drawMotion, 120);
    }
  }
  toggle.addEventListener("click", () => setPlaying(!timer));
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
          if (timer) setPlaying(true);
          dialog.style.setProperty("--tint", isEnemy ? "#ff9575" : classColor(actor.id));
          text(element("guide-kind"), isEnemy ? "感染者" : "小队成员");
          text(element("guide-number"), String(index + 1).padStart(2, "0"));
          text(element("guide-name"), actor.name);
          text(element("guide-description"), actor.description);
          text(element("guide-stats"), "生命 " + actor.maxHp + "　移速 " + actor.moveSpeed +
            (isEnemy ? "" : "　视距 " + actor.visionRange));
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
    const offsets: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowDown: 3, ArrowUp: -3 };
    const step = offsets[event.key];
    if (!step) return;
    event.preventDefault();
    const next = photos[(selected + step + photos.length) % photos.length];
    next.click();
    next.focus({ preventScroll: true });
  });
}

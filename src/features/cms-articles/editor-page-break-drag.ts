import type { Node } from "@tiptap/pm/model";
import type { EditorView } from "@tiptap/pm/view";
import { isAndroid } from "@/lib/platform";

type Boundary = { position: number; valid: boolean };
type Point = { x: number; y: number };
type Drag = {
  doc: Node;
  source: number;
  pointerId: number;
  start: Point;
  point: Point;
  active: boolean;
  dirty: boolean;
  target: number | null;
  boundaries: Boundary[];
  scroller: HTMLElement;
};

// 仅控制指针、命中与滚动；正文事务和 Decoration 由分页扩展负责。
export function createPageBreakDrag(
  view: EditorView,
  actions: {
    boundaries: (source: number) => Boundary[];
    move: (source: number, target: number) => boolean;
    preview: (source: number | null, target: number | null) => void;
  },
) {
  const doc = view.dom.ownerDocument;
  const win = doc.defaultView!;
  let drag: Drag | null = null;
  let frame = 0;

  function scrollParent() {
    for (
      let parent = view.dom.parentElement;
      parent;
      parent = parent.parentElement
    )
      if (/(auto|scroll)/.test(win.getComputedStyle(parent).overflowY))
        return parent;
    return (doc.scrollingElement ?? doc.documentElement) as HTMLElement;
  }

  function viewport(current: Drag) {
    const body = view.dom.getBoundingClientRect();
    const scroll = current.scroller.getBoundingClientRect();
    const pageScroll =
      current.scroller === (doc.scrollingElement ?? doc.documentElement);
    return {
      left: Math.max(0, body.left, pageScroll ? 0 : scroll.left),
      right: Math.min(
        win.innerWidth,
        body.right,
        pageScroll ? win.innerWidth : scroll.right,
      ),
      top: Math.max(0, body.top, pageScroll ? 0 : scroll.top),
      bottom: Math.min(
        win.innerHeight,
        body.bottom,
        pageScroll ? win.innerHeight : scroll.bottom,
      ),
    };
  }

  function inside(point: Point, rect: ReturnType<typeof viewport>) {
    return (
      point.x >= rect.left &&
      point.x <= rect.right &&
      point.y >= rect.top &&
      point.y <= rect.bottom
    );
  }

  function destination(current: Drag) {
    if (!inside(current.point, viewport(current))) return null;
    let nearest: Boundary | undefined;
    let distance = Infinity;
    for (const boundary of current.boundaries) {
      const { position } = boundary;
      const before = current.doc.resolve(position).nodeBefore;
      const previous = before ? view.nodeDOM(position - before.nodeSize) : null;
      const next = view.nodeDOM(position);
      const previousRect =
        previous instanceof win.HTMLElement
          ? previous.getBoundingClientRect()
          : null;
      const nextRect =
        next instanceof win.HTMLElement ? next.getBoundingClientRect() : null;
      if (!previousRect && !nextRect) continue;
      const y =
        previousRect && nextRect
          ? (previousRect.bottom + nextRect.top) / 2
          : (previousRect?.bottom ?? nextRect!.top);
      const delta = Math.abs(y - current.point.y);
      if (delta < distance) {
        nearest = boundary;
        distance = delta;
      }
    }
    return nearest?.valid ? nearest.position : null;
  }

  function cancel(preview = true) {
    const previous = drag;
    drag = null;
    win.cancelAnimationFrame(frame);
    frame = 0;
    doc.removeEventListener("pointermove", onMove, true);
    doc.removeEventListener("pointerup", onUp, true);
    doc.removeEventListener("pointercancel", onCancel, true);
    doc.removeEventListener("keydown", onKey, true);
    doc.removeEventListener("scroll", onScroll, true);
    win.removeEventListener("blur", onCancel);
    win.removeEventListener("resize", onCancel);
    view.dom.removeAttribute("data-cms-page-break-dragging");
    if (previous && view.dom.hasPointerCapture?.(previous.pointerId))
      view.dom.releasePointerCapture(previous.pointerId);
    if (previous?.active && preview) actions.preview(null, null);
  }

  function update() {
    if (
      drag &&
      (!view.editable ||
        view.composing ||
        isAndroid() ||
        view.state.doc !== drag.doc)
    )
      cancel();
  }

  function tick() {
    frame = 0;
    const current = drag;
    if (!current?.active) return;
    const rect = viewport(current);
    if (inside(current.point, rect)) {
      const edge = Math.min(40, (rect.bottom - rect.top) / 4);
      const speed =
        current.point.y < rect.top + edge
          ? -12 * (1 - (current.point.y - rect.top) / edge)
          : current.point.y > rect.bottom - edge
            ? 12 * (1 - (rect.bottom - current.point.y) / edge)
            : 0;
      if (speed) {
        const before = current.scroller.scrollTop;
        current.scroller.scrollTop += speed;
        current.dirty ||= current.scroller.scrollTop !== before;
      }
    }
    if (current.dirty) {
      current.dirty = false;
      const target = destination(current);
      if (current.target !== target) {
        current.target = target;
        actions.preview(current.source, target);
      }
    }
    if (drag === current) frame = win.requestAnimationFrame(tick);
  }

  function onMove(event: PointerEvent) {
    const current = drag;
    if (!current || event.pointerId !== current.pointerId) return;
    current.point = { x: event.clientX, y: event.clientY };
    current.dirty = true;
    if (
      !current.active &&
      Math.hypot(
        current.point.x - current.start.x,
        current.point.y - current.start.y,
      ) >= 4
    ) {
      current.active = true;
      view.dom.dataset.cmsPageBreakDragging = "true";
      actions.preview(current.source, null);
      frame = win.requestAnimationFrame(tick);
    }
    event.preventDefault();
  }

  function onUp(event: PointerEvent) {
    const current = drag;
    if (!current || event.pointerId !== current.pointerId) return;
    current.point = { x: event.clientX, y: event.clientY };
    const target = current.active ? destination(current) : null;
    cancel();
    if (target !== null && view.state.doc === current.doc)
      actions.move(current.source, target);
  }

  function onCancel() {
    cancel();
  }
  function onKey(event: KeyboardEvent) {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      cancel();
    }
  }
  function onScroll() {
    if (drag) drag.dirty = true;
  }

  function onDown(event: PointerEvent) {
    if (
      event.button !== 0 ||
      event.pointerType !== "mouse" ||
      event.isPrimary === false ||
      !view.editable ||
      view.composing ||
      isAndroid()
    )
      return;
    const target = event.target;
    if (!(target instanceof win.Element) || target.closest("button, a, input"))
      return;
    const line = target.closest<HTMLElement>(
      '[data-cms-page-break-draggable="true"]',
    );
    if (!line || !view.dom.contains(line)) return;
    cancel();
    const source = Number(line.dataset.cmsPageBreakPosition);
    const boundaries = actions.boundaries(source);
    if (!boundaries.some((b) => b.valid)) return;
    const point = { x: event.clientX, y: event.clientY };
    drag = {
      doc: view.state.doc,
      source,
      pointerId: event.pointerId,
      start: point,
      point,
      active: false,
      dirty: true,
      target: null,
      boundaries,
      scroller: scrollParent(),
    };
    event.preventDefault();
    view.dom.setPointerCapture?.(event.pointerId);
    doc.addEventListener("pointermove", onMove, true);
    doc.addEventListener("pointerup", onUp, true);
    doc.addEventListener("pointercancel", onCancel, true);
    doc.addEventListener("keydown", onKey, true);
    doc.addEventListener("scroll", onScroll, true);
    win.addEventListener("blur", onCancel);
    win.addEventListener("resize", onCancel);
  }

  view.dom.addEventListener("pointerdown", onDown);
  view.dom.addEventListener("lostpointercapture", onCancel);
  return {
    update,
    destroy() {
      cancel(false);
      view.dom.removeEventListener("pointerdown", onDown);
      view.dom.removeEventListener("lostpointercapture", onCancel);
    },
  };
}

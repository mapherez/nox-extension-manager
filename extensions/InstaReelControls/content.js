(() => {
  const CONTROLS_CLASS = "nox-reel-controls";
  const INSET = 12;
  const BAR_HEIGHT = 46;

  let active = null;
  let scheduled = false;

  function formatTime(seconds) {
    if (!Number.isFinite(seconds) || seconds < 0) {
      return "--:--";
    }

    const minutes = Math.floor(seconds / 60);
    const secs = Math.floor(seconds % 60);

    return `${minutes}:${String(secs).padStart(2, "0")}`;
  }

  function getVisibleAreaRatio(rect) {
    const visibleWidth = Math.max(
      0,
      Math.min(rect.right, window.innerWidth) - Math.max(rect.left, 0),
    );

    const visibleHeight = Math.max(
      0,
      Math.min(rect.bottom, window.innerHeight) - Math.max(rect.top, 0),
    );

    const visibleArea = visibleWidth * visibleHeight;
    const totalArea = rect.width * rect.height;

    return totalArea > 0 ? visibleArea / totalArea : 0;
  }

  function findPlayer(video, rect) {
    // Include Instagram's overlay siblings, but stop before the scrolling feed.
    let player = video.parentElement;
    for (let el = player; el && el !== document.body; el = el.parentElement) {
      const box = el.getBoundingClientRect();
      if (!box.width || !box.height) {
        continue;
      }

      if (
        Math.abs(box.left - rect.left) > INSET ||
        Math.abs(box.top - rect.top) > INSET ||
        Math.abs(box.right - rect.right) > INSET ||
        Math.abs(box.bottom - rect.bottom) > INSET ||
        el.scrollHeight > el.clientHeight + 2 ||
        el.scrollWidth > el.clientWidth + 2
      ) {
        break;
      }

      player = el;
    }

    return player;
  }

  function positionControls({ container, controls }, rect) {
    // Keep native controls clickable without moving or relabeling them.
    let bottom = INSET;
    for (const button of container.querySelectorAll(
      'button, [role="button"], svg[aria-label]',
    )) {
      if (controls.contains(button)) {
        continue;
      }

      const box = button.getBoundingClientRect();
      const offset = rect.bottom - box.top;
      if (
        box.width &&
        box.height &&
        box.left < rect.right &&
        box.right > rect.left &&
        box.bottom > rect.bottom - INSET - BAR_HEIGHT &&
        offset > 0 &&
        offset < INSET + BAR_HEIGHT * 2
      ) {
        bottom = Math.max(bottom, Math.ceil(offset) + 8);
      }
    }

    controls.style.bottom = `${bottom}px`;
  }

  function findActiveVideo() {
    const viewportCenterX = window.innerWidth / 2;
    const viewportCenterY = window.innerHeight / 2;

    let best = null;

    document.querySelectorAll("video").forEach((video) => {
      videoSizes.observe(video);
      const rect = video.getBoundingClientRect();

      if (rect.width < 200 || rect.height < 200) {
        return;
      }

      const visibleRatio = getVisibleAreaRatio(rect);
      if (
        !visibleRatio ||
        !video.checkVisibility({
          opacityProperty: true,
          visibilityProperty: true,
        })
      ) {
        return;
      }

      const videoCenterX = rect.left + rect.width / 2;
      const videoCenterY = rect.top + rect.height / 2;

      const horizontalDistance = Math.abs(videoCenterX - viewportCenterX);

      const verticalDistance = Math.abs(videoCenterY - viewportCenterY);

      const score =
        verticalDistance + horizontalDistance * 0.25 - visibleRatio * 300;

      if (!best || score < best.score) {
        best = { video, rect, score };
      }
    });

    return best;
  }

  function blockInstagramInteraction(controls) {
    [
      "pointerdown",
      "pointermove",
      "pointerup",
      "pointercancel",
      "mousedown",
      "mousemove",
      "mouseup",
      "touchstart",
      "touchmove",
      "touchend",
    ].forEach((eventName) => {
      controls.addEventListener(eventName, (event) => {
        event.stopPropagation();
      });
    });

    ["click", "dblclick", "auxclick", "dragstart"].forEach((eventName) => {
      controls.addEventListener(eventName, (event) => {
        event.preventDefault();
        event.stopPropagation();
      });
    });
  }

  function createControls(video, container) {
    const listeners = new AbortController();
    const { signal } = listeners;
    const originalPosition = container.style.position;
    const needsPosition = getComputedStyle(container).position === "static";
    if (needsPosition) {
      container.style.position = "relative";
    }

    const controls = document.createElement("div");
    controls.className = CONTROLS_CLASS;

    Object.assign(controls.style, {
      position: "absolute",
      left: `${INSET}px`,
      right: `${INSET}px`,
      height: `${BAR_HEIGHT}px`,

      display: "none",
      alignItems: "center",
      gap: "10px",

      padding: "0 12px",
      boxSizing: "border-box",

      background: "rgba(0, 0, 0, 0.72)",
      backdropFilter: "blur(8px)",
      borderRadius: "10px",

      color: "#fff",
      fontFamily: "Arial, sans-serif",

      zIndex: "2147483647",
      pointerEvents: "auto",
      userSelect: "none",
    });

    const playButton = document.createElement("button");

    playButton.type = "button";
    playButton.setAttribute("aria-label", "Play or pause");

    Object.assign(playButton.style, {
      width: "32px",
      height: "32px",
      border: "none",
      background: "transparent",
      color: "white",
      fontSize: "18px",
      cursor: "pointer",
      padding: "0",
      flexShrink: "0",
    });

    const seek = document.createElement("input");

    seek.type = "range";
    seek.min = "0";
    seek.max = "1000";
    seek.value = "0";
    seek.setAttribute("aria-label", "Video progress");

    Object.assign(seek.style, {
      flex: "1",
      minWidth: "0",
      cursor: "pointer",
      touchAction: "none",
      userSelect: "none",
    });

    seek.draggable = false;

    const time = document.createElement("span");

    Object.assign(time.style, {
      minWidth: "82px",
      textAlign: "right",
      whiteSpace: "nowrap",
      fontSize: "12px",
      flexShrink: "0",
    });

    const fullscreenButton = document.createElement("button");

    fullscreenButton.type = "button";
    fullscreenButton.textContent = "⛶";
    fullscreenButton.title = "Fullscreen";
    fullscreenButton.setAttribute("aria-label", "Toggle fullscreen");

    Object.assign(fullscreenButton.style, {
      width: "32px",
      height: "32px",
      border: "none",
      background: "transparent",
      color: "white",
      fontSize: "20px",
      cursor: "pointer",
      padding: "0",
      flexShrink: "0",
    });

    controls.append(playButton, seek, time, fullscreenButton);

    container.appendChild(controls);

    let isSeeking = false;

    function syncVisibility() {
      controls.style.display =
        isSeeking || container.matches(":hover") ? "flex" : "none";
    }

    container.addEventListener(
      "mouseenter",
      () => {
        syncVisibility();
        scheduleEvaluation();
      },
      { signal },
    );
    container.addEventListener("mouseleave", syncVisibility, { signal });
    syncVisibility();
    blockInstagramInteraction(controls);

    function update() {
      if (!controls.isConnected) {
        return;
      }

      playButton.textContent = video.paused ? "▶" : "❚❚";

      const duration = video.duration;
      const currentTime = video.currentTime;

      if (Number.isFinite(duration) && duration > 0) {
        seek.value = String(
          Math.round((currentTime / duration) * Number(seek.max)),
        );

        time.textContent =
          `${formatTime(currentTime)} / ` + `${formatTime(duration)}`;
      } else {
        time.textContent = `${formatTime(currentTime)} / --:--`;
      }

      fullscreenButton.textContent = document.fullscreenElement ? "🡼" : "⛶";
    }

    playButton.addEventListener("click", (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      if (video.paused) {
        video.play().catch(() => {});
      } else {
        video.pause();
      }

      update();
    });

    function seekFromPointer(event) {
      if (!Number.isFinite(video.duration) || video.duration <= 0) {
        return;
      }

      const rect = seek.getBoundingClientRect();
      const ratio = Math.min(
        1,
        Math.max(0, (event.clientX - rect.left) / rect.width),
      );

      seek.value = String(Math.round(ratio * Number(seek.max)));
      video.currentTime = ratio * video.duration;
      update();
    }

    seek.addEventListener("input", (event) => {
      event.stopPropagation();

      if (!Number.isFinite(video.duration) || video.duration <= 0) {
        return;
      }

      video.currentTime =
        (Number(seek.value) / Number(seek.max)) * video.duration;

      update();
    });

    seek.addEventListener("pointerdown", (event) => {
      isSeeking = true;

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      seek.setPointerCapture?.(event.pointerId);
      seekFromPointer(event);
    });

    seek.addEventListener("pointermove", (event) => {
      if (!isSeeking) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      seekFromPointer(event);
    });

    const finishSeeking = (event) => {
      if (!isSeeking) {
        return;
      }

      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      seekFromPointer(event);
      isSeeking = false;

      if (seek.hasPointerCapture?.(event.pointerId)) {
        seek.releasePointerCapture(event.pointerId);
      }

      syncVisibility();
    };

    seek.addEventListener("pointerup", finishSeeking);
    seek.addEventListener("pointercancel", (event) => {
      isSeeking = false;
      event.stopPropagation();

      syncVisibility();
    });

    seek.addEventListener("change", (event) => {
      event.stopPropagation();
      event.stopImmediatePropagation();
    });

    fullscreenButton.addEventListener("click", async (event) => {
      event.preventDefault();
      event.stopPropagation();
      event.stopImmediatePropagation();

      try {
        if (!document.fullscreenElement) {
          await video.requestFullscreen();
        } else {
          await document.exitFullscreen();
        }
      } catch (error) {
        console.error("[NoX] Fullscreen failed:", error);
      }

      update();
    });

    [
      "timeupdate",
      "loadedmetadata",
      "loadeddata",
      "durationchange",
      "play",
      "pause",
      "seeking",
      "seeked",
    ].forEach((eventName) => {
      video.addEventListener(eventName, update, { signal });
    });
    document.addEventListener("fullscreenchange", update, { signal });

    update();

    return {
      video,
      container,
      controls,
      remove() {
        listeners.abort();
        controls.remove();
        if (needsPosition && container.style.position === "relative") {
          container.style.position = originalPosition;
        }
      },
    };
  }

  function evaluateActiveVideo() {
    scheduled = false;

    const candidate = findActiveVideo();

    if (!candidate) {
      active?.remove();
      active = null;
      return;
    }

    const { video, rect } = candidate;
    const container = findPlayer(video, rect);
    if (
      active?.video !== video ||
      active.container !== container ||
      !active.controls.isConnected
    ) {
      active?.remove();
      active = createControls(video, container);
    }

    positionControls(active, rect);
  }

  function scheduleEvaluation() {
    if (scheduled) {
      return;
    }

    scheduled = true;

    requestAnimationFrame(evaluateActiveVideo);
  }

  window.addEventListener("scroll", scheduleEvaluation, {
    capture: true,
    passive: true,
  });

  window.addEventListener("resize", scheduleEvaluation, {
    passive: true,
  });

  document.addEventListener("fullscreenchange", scheduleEvaluation);
  document.addEventListener("loadedmetadata", scheduleEvaluation, true);
  document.addEventListener("play", scheduleEvaluation, true);

  // Instagram can reveal an existing, previously zero-sized player without adding nodes.
  const videoSizes = new ResizeObserver((entries, observer) => {
    for (const { target } of entries) {
      if (!target.isConnected) {
        observer.unobserve(target);
      }
    }
    scheduleEvaluation();
  });

  const mutationObserver = new MutationObserver((mutations) => {
    if (mutations.some(({ target }) => !active?.controls.contains(target))) {
      scheduleEvaluation();
    }
  });

  mutationObserver.observe(document.body, {
    childList: true,
    subtree: true,
  });

  scheduleEvaluation();
})();

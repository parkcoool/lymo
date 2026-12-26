"use strict";

const seek = document.querySelector("#seek");
const time = document.querySelector("#time");
const lyrics = document.querySelectorAll("#lyric span");
const buckets = document.querySelectorAll("#bucket span");

function updatePosition() {
  const deciseconds = Number(seek.value);
  const line = Math.floor(deciseconds / 30);
  const bucket = Math.floor(deciseconds / 50);
  const label = (deciseconds / 10).toFixed(1) + "초";
  time.value = label;
  lyrics.forEach((el, i) => el.classList.toggle("on", i === line));
  buckets.forEach((el, i) => el.classList.toggle("on", i === bucket));
  seek.setAttribute("aria-valuetext",
    `${label}, ${line + 1}번째 줄, ${bucket * 5}초에서 ${bucket * 5 + 5}초 구간`);
}
seek.addEventListener("input", updatePosition);
updatePosition();

const dialog = document.querySelector("dialog");
const preview = document.querySelector("#view");
const caption = document.querySelector("#caption");
const prefs = document.querySelector("#prefs");
for (const button of document.querySelectorAll(".shot, .show-settings")) {
  button.addEventListener("click", () => {
    const img = button.querySelector("img") ?? prefs;
    preview.src = img.src;
    preview.alt = img.alt;
    caption.textContent = button.getAttribute("aria-label").replace(/ 확대$/, "");
    dialog.showModal();
  });
}
document.querySelector("#dismiss").addEventListener("click", () => dialog.close());
dialog.addEventListener("click", (event) => {
  if (event.target === dialog) dialog.close();
});

for (const trigger of document.querySelectorAll('button[aria-haspopup="dialog"][aria-controls]')) {
  const movie = document.getElementById(trigger.getAttribute("aria-controls"));
  const video = movie.querySelector("video");
  const chapters = Array.from(movie.querySelectorAll("[data-at]"));
  const scene = movie.querySelector(".scene");

  function selectScene() {
    const active = chapters.findLast(button => Number(button.dataset.at) <= video.currentTime);
    if (!active || active.hasAttribute("aria-current")) return;
    for (const button of chapters) button.removeAttribute("aria-current");
    active.setAttribute("aria-current", "time");
    scene.textContent = active.dataset.text;
  }
  function playVideo() {
    // Native controls stay available if the browser requires another explicit tap.
    video.play().catch(() => {});
  }

  trigger.addEventListener("click", () => {
    movie.showModal();
    video.currentTime = 0;
    selectScene();
    playVideo();
  });
  for (const chapter of chapters) {
    chapter.addEventListener("click", () => {
      video.currentTime = Number(chapter.dataset.at);
      selectScene();
      playVideo();
    });
  }
  video.addEventListener("timeupdate", selectScene);
  movie.querySelector(".stop").addEventListener("click", () => movie.close());
  movie.addEventListener("click", event => {
    if (event.target === movie) movie.close();
  });
  movie.addEventListener("close", () => {
    // The previous close event can arrive after a quick reopen.
    if (!movie.open) video.pause();
  });
}

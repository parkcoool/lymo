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

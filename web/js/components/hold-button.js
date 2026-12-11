// Press-and-hold button for deliberate actions. Fires a "hold" event after
// `hold-ms` (default 1000) of continuous press; releasing early cancels.
// <hold-button hold-ms="1000">Clear software stop</hold-button>

class HoldButton extends HTMLElement {
  connectedCallback() {
    this.classList.add("hold-button");
    this.innerHTML = `<span class="hold-fill"></span><span class="hold-label">${this.innerHTML}</span>`;
    this.fill = this.querySelector(".hold-fill");
    this.holdMs = Number(this.getAttribute("hold-ms") ?? 1000);
    this.timer = null;
    this.addEventListener("pointerdown", this.start);
    for (const ev of ["pointerup", "pointerleave", "pointercancel"]) this.addEventListener(ev, this.cancel);
    this.addEventListener("contextmenu", (e) => e.preventDefault());
  }

  start = (event) => {
    if (this.hasAttribute("disabled")) return;
    event.preventDefault();
    this.fill.style.transition = `width ${this.holdMs}ms linear`;
    this.fill.style.width = "100%";
    this.timer = setTimeout(() => {
      this.cancel();
      this.dispatchEvent(new CustomEvent("hold"));
    }, this.holdMs);
  };

  cancel = () => {
    clearTimeout(this.timer);
    this.fill.style.transition = "none";
    this.fill.style.width = "0";
  };
}

customElements.define("hold-button", HoldButton);

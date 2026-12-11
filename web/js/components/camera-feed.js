// Colour camera card: JPEG/PNG CompressedImage shown in an <img> via a Blob URL.
// <camera-feed label="Color camera" topic="/camera/camera/color/image_raw/compressed"
//              rates="0,0.5,1,2,5,10,15,30" default-fps="2"></camera-feed>

import { ImageFeed } from "./image-feed.js";

class CameraFeed extends ImageFeed {
  viewerHtml() {
    return `<img alt="">`;
  }

  showFrame(msg) {
    const img = this.querySelector("img");
    const mime = msg.format.includes("png") ? "image/png" : "image/jpeg";
    if (typeof msg.data === "string") {
      img.src = `data:${mime};base64,${msg.data}`; // JSON fallback
      return;
    }
    const previous = img.src;
    img.src = URL.createObjectURL(new Blob([msg.data], { type: mime }));
    if (previous.startsWith("blob:")) URL.revokeObjectURL(previous);
  }
}

customElements.define("camera-feed", CameraFeed);

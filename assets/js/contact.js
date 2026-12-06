(() => {
  "use strict";

  const button = document.getElementById("copy");
  const link = document.getElementById("mail");
  const status = document.getElementById("copyMsg");
  if (!button || !link || !status) return;

  let timer;
  const say = (text) => {
    status.textContent = text;
    clearTimeout(timer);
    timer = setTimeout(() => {
      status.textContent = "";
    }, 2500);
  };

  button.addEventListener("click", async () => {
    const address = link.textContent.trim();
    try {
      await navigator.clipboard.writeText(address);
      say("Copied");
    } catch {
      const range = document.createRange();
      range.selectNodeContents(link);
      const selection = getSelection();
      selection.removeAllRanges();
      selection.addRange(range);
      say("Press Ctrl+C to copy");
    }
  });
})();

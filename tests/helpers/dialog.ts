// jsdom draws a <dialog> but does not implement showModal() or close(). This stand-in does what the browser does to
// the `open` attribute, which is all the tests look at. Import it for its effect: `import "./helpers/dialog";`
HTMLDialogElement.prototype.showModal = function showModal(this: HTMLDialogElement) {
  this.setAttribute("open", "");
};
HTMLDialogElement.prototype.close = function close(this: HTMLDialogElement) {
  this.removeAttribute("open");
};

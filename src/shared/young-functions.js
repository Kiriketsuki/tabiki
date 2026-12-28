// Functions that the PDF viewer needs and that the oldest browsers of Tabiki lack. The
// build puts this text at the top of both viewer files, because the worker of the viewer
// does not see the page. The names of the files change with it, so a phone gets new files.

Promise.withResolvers ??= function withResolvers() {
  let resolve
  let reject
  const promise = new this((onAnswer, onFault) => {
    resolve = onAnswer
    reject = onFault
  })
  return { promise, resolve, reject }
}

ArrayBuffer.prototype.transferToFixedLength ??= function transfer(
  length = this.byteLength,
) {
  const copy = new Uint8Array(length)
  copy.set(new Uint8Array(this, 0, Math.min(length, this.byteLength)))
  return copy.buffer
}

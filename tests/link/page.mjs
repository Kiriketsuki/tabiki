// Runs one expression in the page of the app and prints the answer as JSON.
const [, , expression] = process.argv
const pages = await (await fetch('http://127.0.0.1:9222/json')).json()
const page = pages.find((one) => one.type === 'page')
const socket = new WebSocket(page.webSocketDebuggerUrl)
await new Promise((resolve, reject) => {
  socket.onopen = resolve
  socket.onerror = () => reject(new Error('The page gives no connection.'))
})
const answer = new Promise((resolve) => {
  socket.onmessage = ({ data }) => {
    const message = JSON.parse(data)
    if (message.id === 1) resolve(message.result)
  }
})
socket.send(
  JSON.stringify({
    id: 1,
    method: 'Runtime.evaluate',
    params: { expression, awaitPromise: true, returnByValue: true },
  }),
)
console.log(JSON.stringify((await answer).result.value))
socket.close()

(() => {
  const messageSource = 'staylens-hopper-page'
  const localEndpoint = 'http://localhost:3000/api/hopper-capture'

  window.addEventListener('message', (event) => {
    if (
      event.source !== window ||
      event.origin !== window.location.origin ||
      event.data?.source !== messageSource ||
      event.data?.type !== 'lodgings-response'
    ) {
      return
    }

    fetch(localEndpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        'x-staylens-bridge': '1',
      },
      body: JSON.stringify({
        requestBody: event.data.requestBody,
        response: event.data.response,
      }),
    }).catch(() => {})
  })
})()


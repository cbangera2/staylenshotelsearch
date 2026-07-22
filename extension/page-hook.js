(() => {
  const endpoint = '/commerce-api/v1/stays/lodgings'
  const messageSource = 'staylens-hopper-page'
  const originalFetch = window.fetch

  function requestUrl(input) {
    if (typeof input === 'string') return input
    if (input instanceof URL) return input.href
    return input?.url ?? ''
  }

  function requestBody(input, init) {
    if (typeof init?.body === 'string') return init.body
    if (typeof input?.body === 'string') return input.body
  }

  window.fetch = async function staylensFetch(input, init) {
    const response = await originalFetch.apply(this, arguments)
    const url = requestUrl(input)
    const body = requestBody(input, init)

    if (url.includes(endpoint) && response.ok && body) {
      response
        .clone()
        .json()
        .then((payload) => {
          window.postMessage(
            {
              source: messageSource,
              type: 'lodgings-response',
              requestBody: body,
              response: payload,
            },
            window.location.origin,
          )
        })
        .catch(() => {})
    }

    return response
  }
})()


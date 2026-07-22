# Staylens Hopper Bridge

This unpacked Chrome extension observes the lodging response that Hopper already makes in the user's ordinary browser session. It sends only the captured request body and response to the local Staylens server, which immediately normalizes the data and stores no cookies, request headers, or opaque booking tokens.

## Install locally

1. Open `chrome://extensions`.
2. Enable **Developer mode**.
3. Choose **Load unpacked**.
4. Select this `extension/` directory.
5. Keep Staylens running at `http://localhost:3000`.

The extension runs only on `https://hopper.com/*` and can contact only the local Staylens server.


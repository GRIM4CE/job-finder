export const BLOCKED_PAGE_HTML = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Job Finder</title>
    <style>
      body {
        margin: 0;
        background: #fdfaf6;
        color: #3a424a;
        font-family: system-ui, sans-serif;
        font-size: 1rem;
        line-height: 1.5;
      }
      main {
        box-sizing: border-box;
        max-width: 24rem;
        padding: 5rem 1.25rem 2.5rem;
      }
      .name {
        margin: 0;
        padding-bottom: 2.5rem;
        border-bottom: 1px solid #e6dcce;
        color: #20262b;
        font-size: 1.875rem;
        font-weight: 700;
        line-height: 1.2;
        letter-spacing: -0.02em;
      }
      h1 {
        margin: 1.25rem 0 0;
        color: #20262b;
        font-size: 1.125rem;
        font-weight: 600;
        line-height: 1.3;
      }
      .reason {
        margin: 0.75rem 0 0;
      }
    </style>
  </head>
  <body>
    <main>
      <p class="name">Job Finder</p>
      <h1>Not available to this login</h1>
      <p class="reason">
        This app answers only its owner's Tailscale login. This request came
        from another login, or did not come through Tailscale.
      </p>
    </main>
  </body>
</html>
`;

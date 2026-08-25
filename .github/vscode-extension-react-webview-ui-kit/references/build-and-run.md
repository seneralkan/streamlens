# Build and Runtime Instructions

1. Compile the React bundle into production files:

   ```bash
   cd webview-ui
   npm run build
   ```

2. Return to the root project directory and press **F5** to launch a Development Extension Host window.

3. In the new window, hit `Ctrl+Shift+P` (or `Cmd+Shift+P` on macOS) and run your registered command: `React Toolkit Panel`.

## Tips

- Re-run `npm run build` in `webview-ui/` after any frontend change, then reload the Extension Development Host window (`Cmd+R` / `Ctrl+R`) to pick up the new bundle.
- If the panel renders blank, confirm the compiled assets exist at `webview-ui/dist/assets/index.js` and `index.css`, and that `localResourceRoots` points at `webview-ui/dist`.
- CSP violations appear in the webview Developer Tools console (`Developer: Open Webview Developer Tools`) — check there first when scripts or styles fail to load.

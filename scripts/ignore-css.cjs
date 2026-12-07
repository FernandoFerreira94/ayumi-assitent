// Scripts rodam fora do bundler: `import "./x.css"` dos componentes vira nada (cada script embute o CSS de que precisa)
require.extensions[".css"] = () => {};

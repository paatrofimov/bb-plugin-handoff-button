# bb-plugin-handoff-button

A [bb](https://getbb.app) plugin that adds a **Handoff** button to the thread composer: pick any model of any
provider installed on the thread's machine and start a new continuation thread nested under the current one. See
[PLUGIN_OVERVIEW.md](PLUGIN_OVERVIEW.md) for the behavior.

## Install

```sh
bb plugin install https://github.com/paatrofimov/bb-plugin-handoff-button.git
```

## Develop

```sh
npm install --include=dev
bb plugin build .
bb plugin install .
```

After editing, run `bb plugin build .` and `bb plugin reload handoff-button`. Its log:
`bb plugin logs handoff-button`.

## License

[MIT](LICENSE)

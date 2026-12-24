# Blind Link

Links and embeds for Obsidian that stay hidden from Graph view.

Every regular link in Obsidian adds a line to the graph. Too many links turn the graph into noise, and too few make notes hard to navigate. Blind Link splits these two jobs:

- **Regular links** `[[Note]]` are for the connections that matter. They build the graph.
- **Blind links** `((Note))` do the routine work: quick jumps, quotes and secondary notes. The graph does not see them.

The graph shows only the structure you chose, and navigation stays easy.

## Syntax

Blind links work like regular links, but with round brackets.

| Write | Result |
| --- | --- |
| `((Note))` | Link to a note |
| `((Note\|text))` | Link with your own text |
| `((Note#Heading))` | Link to a heading |
| `((Note#^block-id))` | Link to a block |
| `((#Heading))` | Link inside the same note |
| `!((Note))` | Embed a note |
| `!((Note#Heading))` | Embed a part of a note |
| `!((image.png\|300))` | Embed an image with a width |
| `!((file.pdf#page=2))` | Embed a PDF at a page |

In a property, put the link in quotes, as with regular links: `up: "((Note))"`.

## Features

- **Suggestions.** Type `((` to find a note, then `#` for headings, `^` for blocks or `|` for the display text and aliases. If a block has no ID, the plugin adds one.
- **All modes.** Works in Source mode, Live Preview, Reading view and properties.
- **Embeds.** Notes, headings, blocks, images, audio, video, PDF files, canvases and bases. Headings and nested lists in embedded notes can be folded.
- **Links stay up to date.** Blind links are updated when you rename or move a file, or change a heading.
- **Blind backlinks.** A side panel shows which notes have blind links to the current one. Open it with the command **Open blind backlinks**.
- **Page preview.** Hold `Ctrl` and hover over a blind link in the editor.

## Settings

- **Language:** system, English or Russian.
- **Link color:** as in your theme, or your own.
- **Underline style:** none, solid, dashed or dotted; always visible or only on hover.
- **Embed line style:** the same as links, or its own.
- **Ribbon icon:** opens the blind backlinks panel.

## Installation

### From Obsidian

Open **Settings → Community plugins → Browse**, search for **Blind Link**, then install and enable it.

### Manually

1. Download `main.js`, `manifest.json` and `styles.css` from the [latest release](https://github.com/PhoenixBirdy/blind-link/releases/latest).
2. Put them into `<your vault>/.obsidian/plugins/blind-link/`.
3. Restart Obsidian and enable **Blind Link** in **Settings → Community plugins**.

## Good to know

- The plugin is for desktop only. It is tested on Windows 11; macOS and Linux have not been tested yet.
- It is tested with the **Minimal** theme. Other themes have not been tested yet.
- Obsidian does not index blind links. They are not in Graph view, and not in the built-in Backlinks and Outgoing links panels.
- Without the plugin, `((Note))` is shown as plain text. Your notes are not damaged.
- The plugin edits your notes only to update blind links after a rename, to add a block ID when you choose a block, and to keep the quotes around blind links in properties. Updates after a rename follow the Obsidian setting **Automatically update internal links**.
- Support for blind links in the properties of pop-out windows is new. If something does not work there, please open an issue.
- The plugin reads the list of files in your vault. It needs the list to suggest notes, to update blind links and to find blind backlinks.
- The plugin does not use the network and does not collect any data.

## Development

You need [Node.js](https://nodejs.org) 22 or later.

```bash
git clone https://github.com/PhoenixBirdy/blind-link.git
cd blind-link
npm install
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Builds `main.js` with debug commands and rebuilds it on every change |
| `npm run build` | Checks types and builds the release version of `main.js` |
| `npm test` | Runs the unit tests |
| `npm run lint` | Checks the code with the Obsidian lint rules |

The source code is in `src`:

| Folder | Contents |
| --- | --- |
| `core` | Parsing and rewriting of links; no user interface |
| `editor` | Source mode and Live Preview |
| `reading` | Reading view |
| `embeds` | Embedded content |
| `suggest` | Suggestions |
| `properties` | Links in properties |
| `backlinks` | Blind backlinks panel |
| `updater` | Updates after a rename or a heading change |
| `settings`, `i18n` | Settings tab and translations |
| `debug` | Debug commands; not included in the release |

To release a new version, describe it in `CHANGELOG.md`, commit, then run `npm version patch` (or `minor`, `major`) and `git push --follow-tags`. GitHub Actions builds the plugin and creates a draft release with this description; publish it on GitHub.

Found a bug or have an idea? [Open an issue](https://github.com/PhoenixBirdy/blind-link/issues).

## License

[MIT](LICENSE)

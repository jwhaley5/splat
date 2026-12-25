# Spec Delta

## ADDED Requirements

### Requirement: Public pages are built as finished HTML
The web build SHALL write a complete HTML page for `/writing`, for `/writing/<slug>` of every post in the post registry, and for `/design`, each with its content inside the page's root element, so it can be read without running JavaScript.

#### Scenario: Open a post without JavaScript
- **WHEN** `/writing/<slug>` is fetched and not run as a script
- **THEN** the HTML contains the post's title, text and figures

#### Scenario: A new post
- **WHEN** a post is added to the registry
- **THEN** the next build writes its page with no other list of addresses changed

#### Scenario: Signed-in pages
- **WHEN** the build finishes
- **THEN** the library, a scan's page and `/auth/callback` have no page of their own and are served from the shell, as before

### Requirement: Each public page describes itself
Each prerendered page SHALL have its own title and description, and a post's page SHALL carry Open Graph and Twitter tags for its title, summary, `article` type, publication date and tags.

#### Scenario: Link preview
- **WHEN** a post's address is shared somewhere that reads the page's tags without running scripts
- **THEN** the preview shows the post's title and summary, not the site's

#### Scenario: Index and design pages
- **WHEN** `/writing` or `/design` is fetched
- **THEN** its title and description name that page

### Requirement: The client takes over without a flash
The client SHALL attach to a prerendered page without replacing or redrawing its content, and SHALL still build the page itself when there is none.

#### Scenario: Anonymous reader
- **WHEN** someone not signed in opens a post
- **THEN** the page looks the same before and after the script runs, and the console shows no hydration warning

#### Scenario: Signed-in reader
- **WHEN** someone with a stored session opens a post
- **THEN** the post does not move or redraw, and their email appears in the header once the session is renewed

#### Scenario: An address with no page
- **WHEN** the shell is served for `/scans/<id>`
- **THEN** the client builds the page itself, as before

### Requirement: Building needs no account or network
The build SHALL render public pages without AWS settings, a signed-in session or network access, and SHALL fail, naming the address, when a public page does not render.

#### Scenario: Build on a clean machine
- **WHEN** the web build runs with no `config.json` and no AWS profile
- **THEN** it still writes every public page

#### Scenario: A post that cannot render
- **WHEN** a post throws while rendering
- **THEN** the build fails and names the post's address

### Requirement: Site address gates the absolute links
When a site address is configured at build time, public pages SHALL carry a canonical link and `og:url`, and the build SHALL write `sitemap.xml` listing `/writing` and every post and a `robots.txt` pointing to it; when none is configured, it SHALL write none of these.

#### Scenario: Site address set
- **WHEN** the build runs with `SITE_ORIGIN=https://example.org`
- **THEN** a post's page links `https://example.org/writing/<slug>` as canonical, and the sitemap lists it

#### Scenario: Site address not set
- **WHEN** the build runs without it
- **THEN** no canonical link, `og:url`, sitemap or robots file is written, and no absolute address is invented

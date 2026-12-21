## ADDED Requirements

### Requirement: Browser gallery loads photo previews on demand
The browser gallery SHALL request the preview image of a gallery tile only when the tile is visible or within a short distance of the visible area. It SHALL NOT request previews for tiles that have not come near the visible area. Previews that were already loaded SHALL stay displayed while the page is open, and a tile that fails to load SHALL still show the unavailable state.

#### Scenario: Opening a large gallery
- **WHEN** a viewer opens a gallery with more photos than fit on the screen
- **THEN** the browser SHALL request previews only for the tiles in and near the visible area, and the visible tiles SHALL appear without waiting for hidden ones

#### Scenario: Scrolling down
- **WHEN** the viewer scrolls further down the gallery
- **THEN** the browser SHALL request the previews of the tiles that come near the visible area before they are shown

#### Scenario: Gallery redraw
- **WHEN** the open gallery is redrawn because new photos arrived or the language changed
- **THEN** the browser SHALL again request previews only for tiles in and near the visible area

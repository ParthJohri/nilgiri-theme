# Where the scenes come from

The maps in `maps/` were made for this project from public data:

| Used for | Source |
| --- | --- |
| Ground and reefs of the Nilgiri Hills, Kanchenjunga and the Maldives | Contains modified Copernicus Sentinel data 2022 and 2024 (Sentinel-2) |
| Shape of the mountains | SRTM data courtesy of the U.S. Geological Survey, read from [Terrain Tiles](https://registry.opendata.aws/terrain-tiles/) |
| Shape of the land seen from space | Terrain Tiles as well: SRTM and GMTED2010 courtesy of the U.S. Geological Survey, ETOPO1 by the U.S. National Oceanic and Atmospheric Administration |
| City lights | VIIRS night lights of February 2024 by the Earth Observation Group, Payne Institute for Public Policy, Colorado School of Mines, read from the World Bank's [Light Every Night](https://registry.opendata.aws/wb-light-every-night/) archive ([CC BY 4.0](https://creativecommons.org/licenses/by/4.0/)) |
| Ground colours seen from space | Blue Marble by NASA Earth Observatory |
| Clouds seen from space | Picture by the GOES-16 satellite, 14 February 2024, NOAA |
| Stars | Yale Bright Star Catalogue, 5th edition (Hoffleit and Warren, 1991) |

What was changed: the pictures were cut out, cleaned of haze and shadows, and
combined. Fine gullies between the measured heights were added by simulation. The
sea of clouds, the small clouds over the atolls, the waves, the light and the
lightning are simulated too. The clouds in India at Night were photographed over
the Americas and placed here, so they show no real weather.

The maps themselves are shared under
[CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/).

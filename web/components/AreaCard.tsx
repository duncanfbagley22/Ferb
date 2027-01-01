import Link from "next/link";
import {
  AREA_TITLES,
  TILE_COLUMNS,
  TILE_ROWS,
  homeStatus,
  placeTiles,
  type Area,
  type HomeTile,
  type PlacedTile,
  type TileGroup,
} from "@/lib/ferb";

// Same colors as the iOS app (Color.goalMet, goalMissed, setAside and the tile tints).
const GOAL_MET = "rgb(13, 133, 56)";
const GOAL_MISSED = "rgb(204, 10, 18)";
const SET_ASIDE = "rgb(10, 132, 255)";
const YELLOW = "rgb(255, 204, 0)";
const GRAY = "rgb(142, 142, 147)";

const TILE_COLOR: Record<TileGroup, string> = {
  red: GOAL_MISSED,
  yellow: "rgba(255, 204, 0, 0.55)",
  green: GOAL_MET,
  blue: SET_ASIDE,
  lightBlue: "rgba(140, 204, 255, 0.5)",
  gray: "rgba(142, 142, 147, 0.35)",
};

/** Text on a filled circle: white on the dark colors. */
const TILE_TEXT: Record<TileGroup, string> = {
  red: "white",
  yellow: "inherit",
  green: "white",
  blue: "white",
  lightBlue: "inherit",
  gray: "inherit",
};

const STATUS_TINT = {
  none: GRAY,
  done: GOAL_MET,
  due: YELLOW,
  overdue: GOAL_MISSED,
} as const;

export default function AreaCard({ area, tiles }: { area: Area; tiles: HomeTile[] }) {
  const status = homeStatus(tiles);
  const tint = STATUS_TINT[status ?? "none"];
  const needAttention = tiles.filter((t) => t.needsAttention).length;

  return (
    <Link
      href={`/area/${area}`}
      className="flex flex-col items-stretch gap-3 rounded-2xl px-3.5 py-4"
      style={{ backgroundColor: withAlpha(tint, 0.2) }}
      aria-label={`${AREA_TITLES[area]}, ${needAttention} of ${tiles.length} targets need attention`}
    >
      <h2 className="text-center text-base font-semibold">{AREA_TITLES[area]}</h2>
      <TileGrid tiles={tiles} />
    </Link>
  );
}

function TileGrid({ tiles }: { tiles: HomeTile[] }) {
  const placed = placeTiles(tiles);
  return (
    <div
      className="grid gap-1.5"
      style={{
        gridTemplateColumns: `repeat(${TILE_COLUMNS}, 1fr)`,
        gridTemplateRows: `repeat(${TILE_ROWS}, 1fr)`,
        aspectRatio: `${TILE_COLUMNS} / ${TILE_ROWS}`,
      }}
    >
      {placed.map((tile) => (
        <Tile key={tile.id} tile={tile} />
      ))}
    </div>
  );
}

function Tile({ tile }: { tile: PlacedTile }) {
  const style = {
    gridColumn: `${tile.col + 1} / span ${tile.span}`,
    gridRow: `${tile.row + 1} / span ${tile.span}`,
    backgroundColor: TILE_COLOR[tile.group],
  };

  if (tile.isMerged) {
    return (
      <div
        className="flex items-center justify-center rounded-full font-bold tabular-nums"
        style={{
          ...style,
          color: TILE_TEXT[tile.group],
          fontSize: tile.span === 2 ? "1.25rem" : "0.75rem",
        }}
      >
        {tile.count}
      </div>
    );
  }

  return (
    <div className="relative overflow-hidden rounded-md" style={style}>
      {tile.progress != null && (
        <div
          className="absolute inset-x-0 bottom-0"
          style={{ height: `${tile.progress * 100}%`, backgroundColor: GOAL_MET }}
        />
      )}
    </div>
  );
}

/** 'rgb(r, g, b)' -> 'rgba(r, g, b, a)' */
function withAlpha(rgb: string, alpha: number): string {
  return rgb.replace("rgb(", "rgba(").replace(")", `, ${alpha})`);
}

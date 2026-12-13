import type { MenuItem } from "./ui.atoms";

export type MenuListProps = { items: MenuItem[]; x: number; y: number; onDone: () => void };

export type MenuRowProps = { item: Exclude<MenuItem, "separator">; isOpen: boolean; onOpen: () => void; onClose: () => void; onDone: () => void };

export type SubMenuProps = { items: MenuItem[]; onDone: () => void };

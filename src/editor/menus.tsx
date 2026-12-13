import { getDefaultStore, useAtomValue } from "jotai";
import { useEffect, useRef, useState } from "react";
import type { Point } from "../core/geometry";
import type { MenuListProps, MenuRowProps, SubMenuProps } from "./menus.types";
import { menuAtom } from "./ui.atoms";
import { Icon, eventElement } from "./ui";

const store = getDefaultStore();

export function ContextMenu() {
	const menu = useAtomValue(menuAtom);
	useEffect(() => {
		if (!menu) return;
		const closeOnOutsidePress = (event: PointerEvent) => {
			if (!eventElement(event.target)?.closest(".menu")) store.set(menuAtom, null);
		};
		window.addEventListener("pointerdown", closeOnOutsidePress, { capture: true });
		return () => window.removeEventListener("pointerdown", closeOnOutsidePress, { capture: true });
	}, [menu]);
	if (!menu) return null;
	return <MenuList items={menu.items} x={menu.x} y={menu.y} onDone={() => store.set(menuAtom, null)} />;
}

function MenuList({ items, x, y, onDone }: MenuListProps) {
	const ref = useRef<HTMLDivElement>(null);
	const [openIndex, setOpenIndex] = useState<number | null>(null);
	const [position, setPosition] = useState<Point>({ x, y });
	useEffect(() => {
		const element = ref.current;
		if (!element) return;
		const rect = element.getBoundingClientRect();
		const rightmostX = window.innerWidth - rect.width - 6;
		const lowestY = window.innerHeight - rect.height - 6;
		const clampedX = Math.min(x, rightmostX);
		const yAboveBottom = Math.min(y, lowestY);
		const clampedY = Math.max(6, yAboveBottom);
		setPosition({ x: clampedX, y: clampedY });
	}, [x, y]);
	return (
		<div ref={ref} className="menu" style={{ left: position.x, top: position.y }} role="menu">
			{items.map((item, index) =>
				item === "separator" ? (
					<div key={index} className="menu-sep" />
				) : (
					<MenuRow key={index} item={item} isOpen={openIndex === index} onOpen={() => setOpenIndex(index)} onClose={() => setOpenIndex(null)} onDone={onDone} />
				),
			)}
		</div>
	);
}

function MenuRow({ item, isOpen, onOpen, onClose, onDone }: MenuRowProps) {
	const submenuItems = item.items;
	const onClick = () => {
		if (submenuItems) return onOpen();
		onDone();
		item.run?.();
	};
	const className = `menu-item${item.danger ? " danger" : ""}${isOpen ? " open" : ""}`;
	const checkMark = item.checked ? <Icon name="Check" size={12} /> : null;
	return (
		<div className="menu-item-wrap" onPointerEnter={submenuItems ? onOpen : onClose}>
			<button type="button" role="menuitem" className={className} disabled={item.disabled} onClick={onClick}>
				<span className="menu-check">{checkMark}</span>
				<span className="menu-label">{item.label}</span>
				{item.shortcut && <span className="menu-key">{item.shortcut}</span>}
				{submenuItems && <Icon name="ChevronRight" size={12} />}
			</button>
			{submenuItems && isOpen && <SubMenu items={submenuItems} onDone={onDone} />}
		</div>
	);
}

function SubMenu({ items, onDone }: SubMenuProps) {
	const ref = useRef<HTMLSpanElement>(null);
	const [subMenuPoint, setSubMenuPoint] = useState<Point | null>(null);
	useEffect(() => {
		const rect = ref.current?.parentElement?.getBoundingClientRect();
		if (rect) setSubMenuPoint({ x: rect.right - 2, y: rect.top - 4 });
	}, []);
	return <span ref={ref}>{subMenuPoint && <MenuList items={items} x={subMenuPoint.x} y={subMenuPoint.y} onDone={onDone} />}</span>;
}

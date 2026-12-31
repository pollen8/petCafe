import { events } from "../../Events";
import { normalizeItemName } from "../../helpers/itemNames";
import { GameObject } from "../../GameObject";
import { type ResourceState, resoures } from "../../Resources";
import { Vector2 } from "../../Vector2";
import type { SavedInventoryItem } from "../../save/types";
import { Button } from "./Button";
import { InventoryItem } from "./InventoryItem";

type InventoryStack = {
	id: number;
	resource: ResourceState;
	count: number;
	name: string;
};

function resourceFromArt(art: string): ResourceState {
	const image = new Image();
	const state: ResourceState = { image, isLoaded: false };
	image.onload = () => {
		state.isLoaded = true;
	};
	image.onerror = () => {
		console.warn(`Inventory art failed to load: /art/${art}.png`);
	};
	image.src = `/art/${encodeURIComponent(art)}.png`;
	return state;
}

function resourceFromSrc(src: string): ResourceState {
	const image = new Image();
	const state: ResourceState = { image, isLoaded: false };
	image.onload = () => {
		state.isLoaded = true;
	};
	image.onerror = () => {
		console.warn(`Inventory image failed to load: ${src}`);
	};
	image.src = src;
	return state;
}

export class Inventory extends GameObject {
	private items: InventoryStack[] = [
		// { id: 0, resource: resoures.images.rod, count: 1, name: "Rod" },
	];
	private nextId = 0;
	constructor() {
		super({
			position: new Vector2(0, 3),
		});
		const button = new Button({
			resource: resoures.images.rod,
			position: new Vector2(0, 0),
			onClick: () => console.log("Button clicked!"),
		});

		this.addChild(button);
		events.on(
			"HERO_PICKS_UP_ITEM",
			this,
			(data: { image: ResourceState; position: Vector2; name?: string }) => {
				this.addItem(data.image, data.name ?? "");
			},
		);
	}
	private addStack(resource: ResourceState, name: string, count: number) {
		const key = this.resourceKey(resource, name);
		const existing = this.items.find(
			(item) => this.resourceKey(item.resource) === key
		);
		if (existing) {
			existing.count += count;
		} else {
			this.nextId++;
			this.items.push({
				id: this.nextId,
				resource,
				count,
				name,
			});
		}
	}
	addItem(resource: ResourceState, name: string, count = 1) {
		this.addStack(resource, name, count);
		this.renderInventory();
	}
	getSnapshot(): SavedInventoryItem[] {
		return this.items.map((item) => {
			const src = item.resource.image.getAttribute("src") ?? "";
			const artMatch = src.match(/\/art\/([^/]+\.png)$/);
			const art = artMatch ? decodeURIComponent(artMatch[1]) : undefined;
			const resourceKey = Object.entries(resoures.images).find(
				([, state]) => state.image.src === item.resource.image.src
			)?.[0];
			return {
				name: item.name,
				count: item.count,
				...(art ? { art } : {}),
				...(resourceKey ? { resourceKey } : {}),
				...(src ? { src } : {}),
			};
		});
	}
	restoreSnapshot(items: SavedInventoryItem[]) {
		this.items = [];
		this.nextId = 0;
		for (const item of items) {
			if (!item || item.count < 1) continue;
			let resource: ResourceState | undefined;
			if (item.art) {
				resource = resourceFromArt(item.art);
			} else if (item.resourceKey) {
				resource = resoures.images[item.resourceKey];
			} else if (item.src) {
				resource = resourceFromSrc(item.src);
			}
			if (!resource) {
				console.warn(`Inventory item resource not found: ${item.name}`);
				continue;
			}
			this.addStack(resource, item.name, item.count);
		}
		this.renderInventory();
	}
	resourceKey(resource: ResourceState, fallbackName?: string) {
		return (
			resource.image.src ||
			resource.image.currentSrc ||
			fallbackName ||
			"unknown"
		);
	}
	countItemsByName(names: string[]): number {
		const targets = new Set(names.map(normalizeItemName));
		return this.items
			.filter((item) => targets.has(normalizeItemName(item.name)))
			.reduce((total, item) => total + item.count, 0);
	}
	removeItemsByName(names: string[], amount: number): boolean {
		if (this.countItemsByName(names) < amount) return false;
		const targets = new Set(names.map(normalizeItemName));
		let remaining = amount;
		const nextItems: InventoryStack[] = [];
		for (const item of this.items) {
			if (remaining > 0 && targets.has(normalizeItemName(item.name))) {
				const taken = Math.min(item.count, remaining);
				remaining -= taken;
				if (item.count - taken > 0) {
					nextItems.push({ ...item, count: item.count - taken });
				}
			} else {
				nextItems.push(item);
			}
		}
		this.items = nextItems;
		this.renderInventory();
		return true;
	}
	renderInventory() {
		[...this.children].forEach((c) => {
			c.destroy();
		});
		this.items.forEach((item, index) => {
			const sprite = new InventoryItem({
				resource: item.resource,
				position: new Vector2(index * 12, 0),
				count: item.count,
			});
			this.addChild(sprite);
		});
	}

	removeFromInventory(id: number) {
		this.items = this.items.filter((i) => i.id !== id);
		this.renderInventory();
	}
}

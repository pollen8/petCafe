import { events } from "../../Events";
import { findItemByAlias, getItemDef } from "../../gameData";
import { normalizeItemName } from "../../helpers/itemNames";
import { GameObject } from "../../GameObject";
import {
	getImageResourceForArt,
	getImageResourceForResourceKey,
	getImageResourceForSrc,
	recordAssetFailure,
	type ResourceState,
} from "../../assets/runtime";
import { resoures } from "../../Resources";
import { Vector2 } from "../../Vector2";
import type { SavedInventoryItem } from "../../save/types";
import { Button } from "./Button";
import { InventoryItem } from "./InventoryItem";

type InventoryStack = {
	id: number;
	itemId?: string;
	resource: ResourceState;
	count: number;
	name: string;
};

function resourceFromArt(art: string): ResourceState {
	return getImageResourceForArt(art, 16, 16);
}

function resourceFromSrc(src: string): ResourceState {
	return getImageResourceForSrc(src, 16, 16);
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
			(data: {
				image: ResourceState;
				position: Vector2;
				name?: string;
				itemId?: string;
			}) => {
				this.addItem(
					data.image,
					data.name ?? "",
					1,
					data.itemId
				);
			},
		);
	}
	private addStack(
		resource: ResourceState,
		name: string,
		count: number,
		itemId?: string
	) {
		const key = itemId ?? this.resourceKey(resource, name);
		const existing = this.items.find(
			(item) =>
				(item.itemId ?? this.resourceKey(item.resource, item.name)) === key
		);
		if (existing) {
			existing.count += count;
			if (itemId) existing.itemId = itemId;
		} else {
			this.nextId++;
			this.items.push({
				id: this.nextId,
				...(itemId ? { itemId } : {}),
				resource,
				count,
				name,
			});
		}
	}
	addItem(
		resource: ResourceState,
		name: string,
		count = 1,
		itemId?: string
	) {
		this.addStack(resource, name, count, itemId);
		this.renderInventory();
	}
	getSnapshot(): SavedInventoryItem[] {
		return this.items.map((item) => {
			const stateSrc =
				item.resource.src ?? item.resource.image.getAttribute("src") ?? "";
			const imageSrc = item.resource.image.getAttribute("src") ?? "";
			const artMatch = stateSrc.match(/\/art\/([^/]+\.png)$/);
			const art = artMatch
				? decodeURIComponent(artMatch[1])
				: stateSrc.startsWith("art:")
					? stateSrc.slice("art:".length)
					: undefined;
			const resourceKey =
				(stateSrc.startsWith("resource:")
					? stateSrc.slice("resource:".length)
					: undefined) ??
				Object.entries(resoures.images).find(([, state]) =>
					item.resource.assetId
						? state.assetId === item.resource.assetId
						: state.src === item.resource.src
				)?.[0];
			const saveableSrc = imageSrc.startsWith("/") ? imageSrc : "";
			return {
				...(item.itemId ? { itemId: item.itemId } : {}),
				name: item.name,
				count: item.count,
				...(art ? { art } : {}),
				...(resourceKey ? { resourceKey } : {}),
				...(saveableSrc ? { src: saveableSrc } : {}),
			};
		});
	}
	restoreSnapshot(items: SavedInventoryItem[]) {
		this.items = [];
		this.nextId = 0;
		for (const item of items) {
			if (!item || item.count < 1) continue;
			const itemDef =
				getItemDef(item.itemId) ??
				findItemByAlias(item.name) ??
				(item.art ? findItemByAlias(item.art) : undefined);
			const itemId = itemDef?.id ?? item.itemId;
			const art = itemDef?.art ?? item.art;
			const resourceKey = itemDef?.resourceKey ?? item.resourceKey;
			const displayName = itemDef?.name ?? item.name;
			let resource: ResourceState | undefined;
			if (art) {
				resource = resourceFromArt(art);
			} else if (resourceKey) {
				resource = getImageResourceForResourceKey(resourceKey, 16, 16);
			} else if (item.src) {
				resource = resourceFromSrc(item.src);
			} else if (itemDef?.art) {
				resource = resourceFromArt(itemDef.art);
			} else if (itemDef?.resourceKey) {
				resource = getImageResourceForResourceKey(itemDef.resourceKey, 16, 16);
			}
			if (!resource) {
				recordAssetFailure({
					key: `inventory:${displayName}`,
					label: `inventory:${displayName}`,
					error: "inventory item has no art, resource key, or source",
				});
				continue;
			}
			this.addStack(resource, displayName, item.count, itemId);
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
	countItemsByIds(itemIds: string[]): number {
		const targets = new Set(itemIds);
		return this.items
			.filter((item) => item.itemId && targets.has(item.itemId))
			.reduce((total, item) => total + item.count, 0);
	}
	removeItemsByIds(itemIds: string[], amount: number): boolean {
		if (this.countItemsByIds(itemIds) < amount) return false;
		const targets = new Set(itemIds);
		let remaining = amount;
		const nextItems: InventoryStack[] = [];
		for (const item of this.items) {
			if (remaining > 0 && item.itemId && targets.has(item.itemId)) {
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

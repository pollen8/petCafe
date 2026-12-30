import { events } from "../../Events";
import { normalizeItemName } from "../../helpers/itemNames";
import { GameObject } from "../../GameObject";
import { type ResourceState, resoures } from "../../Resources";
import { Vector2 } from "../../Vector2";
import { Button } from "./Button";
import { InventoryItem } from "./InventoryItem";

type InventoryStack = {
	id: number;
	resource: ResourceState;
	count: number;
	name: string;
};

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
	addItem(resource: ResourceState, name: string) {
		const key = this.resourceKey(resource, name);
		const existing = this.items.find(
			(item) => this.resourceKey(item.resource) === key
		);
		if (existing) {
			existing.count += 1;
		} else {
			this.nextId++;
			this.items.push({
				id: this.nextId,
				resource,
				count: 1,
				name,
			});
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
		this.children.forEach((c) => {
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

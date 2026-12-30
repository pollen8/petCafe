import { events } from "../../Events";
import { GameObject } from "../../GameObject";
import { type ResourceState, resoures } from "../../Resources";
import { Vector2 } from "../../Vector2";
import { Button } from "./Button";
import { InventoryItem } from "./InventoryItem";

export class Inventory extends GameObject {
	private items: { id: number; resource: ResourceState; count: number }[] = [
		// { id: 0, resource: resoures.images.rod, count: 1 },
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
		// this.renderInventory();
		events.on(
			"HERO_PICKS_UP_ITEM",
			this,
			(data: { image: ResourceState; position: Vector2; name?: string }) => {
				const key = this.resourceKey(data.image, data.name);
				const existing = this.items.find(
					(item) =>
						this.resourceKey(item.resource) === key,
				);
				if (existing) {
					existing.count += 1;
				} else {
					this.nextId++;
					this.items.push({
						id: this.nextId,
						resource: data.image,
						count: 1,
					});
				}
				this.renderInventory();
			},
		);
	}
	resourceKey(resource: ResourceState, fallbackName?: string) {
		return (
			resource.image.src ||
			resource.image.currentSrc ||
			fallbackName ||
			"unknown"
		);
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

export type QuestObjectiveDef = {
  id: string;
  label: string;
  /** Item names (normalized) that count toward this objective. */
  itemNames: string[];
  required: number;
};

export type QuestDef = {
  id: string;
  title: string;
  description: string;
  giver: string;
  objectives: QuestObjectiveDef[];
  offerText: string;
  turnInText: string;
  completedText: string;
};

export type QuestStatus = "not-started" | "active" | "completed";

export type QuestObjectiveProgress = {
  id: string;
  label: string;
  current: number;
  required: number;
  done: boolean;
};

export type QuestProgress = {
  id: string;
  title: string;
  description: string;
  giver: string;
  status: QuestStatus;
  objectives: QuestObjectiveProgress[];
  readyToTurnIn: boolean;
};

export const QUESTS: QuestDef[] = [
  {
    id: "bobin-portals",
    title: "Bobin's Shiny Request",
    description:
      "Travel through the exits on the beach and bring Bobin 2 crystals and 2 octopus.",
    giver: "Bobin",
    objectives: [
      {
        id: "crystals",
        label: "Crystals",
        itemNames: ["purple-gem", "purple gem", "crystal", "crystals"],
        required: 2,
      },
      {
        id: "octopus",
        label: "Octopus",
        itemNames: ["octopus", "octopuses"],
        required: 2,
      },
    ],
    offerText:
      "These exits you see to the sides are portals to other worlds, bring me 2 crystals from one of them and two octopus from the other.",
    turnInText:
      "You found them! Bobin will treasure these shiny things. Thank you, two-legs.",
    completedText:
      "Bobin is still admiring the shiny crystals. Thank you, two-legs!",
  },
];

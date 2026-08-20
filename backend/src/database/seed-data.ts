export interface SeedTask {
  id: string
  title: string
  details: string
}

export interface SeedColumn {
  id: string
  name: string
  tasks: SeedTask[]
}

export const SEED_COLUMNS: readonly SeedColumn[] = [
  {
    id: "to-do",
    name: "To Do",
    tasks: [
      {
        id: "task-feed-cat",
        title: "Feed the cat",
        details: "Fill the food bowl to the line and give the cat fresh water.",
      },
      {
        id: "task-set-table",
        title: "Set the table",
        details: "Put out plates, cups, forks, and napkins before dinner.",
      },
      {
        id: "task-clothes-away",
        title: "Put clean clothes away",
        details: "Fold the clean clothes and place them in the right drawers.",
      },
    ],
  },
  {
    id: "doing",
    name: "Doing",
    tasks: [
      {
        id: "task-water-plants",
        title: "Water the plants",
        details: "Give each windowsill plant a small cup of water.",
      },
      {
        id: "task-reading-corner",
        title: "Tidy the reading corner",
        details: "Put books on the shelf and cushions back in their places.",
      },
    ],
  },
  {
    id: "check-together",
    name: "Check Together",
    tasks: [
      {
        id: "task-school-bag",
        title: "Pack the school bag",
        details: "Check for homework, a library book, and a water bottle.",
      },
    ],
  },
  {
    id: "done",
    name: "Done",
    tasks: [
      {
        id: "task-toys-away",
        title: "Put toys away",
        details: "Return blocks, games, and art supplies to their boxes.",
      },
      {
        id: "task-recycling",
        title: "Sort the recycling",
        details: "Put paper, cans, and bottles in the correct bins.",
      },
    ],
  },
] as const

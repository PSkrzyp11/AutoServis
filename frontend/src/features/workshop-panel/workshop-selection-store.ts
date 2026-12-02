import { create } from "zustand";

type WorkshopSelectionState = {
  workshopId: string | null;
  select: (workshopId: string) => void;
};

export const useWorkshopSelectionStore = create<WorkshopSelectionState>()((set) => ({
  workshopId: null,
  select: (workshopId) => set({ workshopId }),
}));

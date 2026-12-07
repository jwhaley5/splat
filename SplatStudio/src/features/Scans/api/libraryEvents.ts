/** Lets screens know the library changed, and lets slow work notice that it did. */

const listeners = new Set<() => void>();
let generation = 0;

export const subscribeLibrary = (listener: () => void) => {
    listeners.add(listener);
    return () => {
        listeners.delete(listener);
    };
};

export const notifyLibraryChanged = () =>
    listeners.forEach((listener) => listener());

/**
 * A counter bumped by anything that makes a list fetched earlier stale: a rename, or a different account. Work
 * that fetches a list should read it before fetching and discard the result if it has moved.
 */
export const libraryGeneration = () => generation;

export const bumpLibraryGeneration = () => {
    generation += 1;
};

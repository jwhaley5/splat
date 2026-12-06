import { useEffect, useState } from "react";

type AsyncState<T> = {
    data?: T;
    isLoading: boolean;
    isError: boolean;
    error?: unknown;
};

export const useAsync = <T>(
    load: () => Promise<T>,
    deps: unknown[],
): AsyncState<T> => {
    const [state, setState] = useState<AsyncState<T>>({
        isLoading: true,
        isError: false,
    });

    useEffect(() => {
        let active = true;
        Promise.resolve()
            .then(load)
            .then(
                (data) => {
                    if (active) {
                        setState({ data, isLoading: false, isError: false });
                    }
                },
                (error) => {
                    if (active) {
                        setState({ isLoading: false, isError: true, error });
                    }
                },
            );
        return () => {
            active = false;
        };
    }, deps);

    return state;
};

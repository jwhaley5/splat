import { useEffect, useState } from "react";

type AsyncState<T> = {
    data?: T;
    isLoading: boolean;
    isError: boolean;
    error?: unknown;
};

const LOADING: AsyncState<never> = { isLoading: true, isError: false };

export const useAsync = <T>(
    load: () => Promise<T>,
    deps: unknown[],
): AsyncState<T> => {
    const [state, setState] = useState<AsyncState<T>>(LOADING);

    useEffect(() => {
        let active = true;
        setState((current) => (current.isLoading ? current : LOADING));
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

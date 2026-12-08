// The MathML Core elements the /learn pages use. Browsers render MathML natively, so equations need no library;
// React's types just do not list these tags yet.
import "react";

type MathProps = React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & { display?: "block" | "inline"; mathvariant?: string; stretchy?: string | boolean; columnalign?: string };

declare module "react" {
    namespace JSX {
        interface IntrinsicElements {
            math: MathProps;
            mi: MathProps;
            mn: MathProps;
            mo: MathProps;
            mrow: MathProps;
            mfrac: MathProps;
            msub: MathProps;
            msup: MathProps;
            msubsup: MathProps;
            munder: MathProps;
            mover: MathProps;
            munderover: MathProps;
            mtext: MathProps;
            mtable: MathProps;
            mtr: MathProps;
            mtd: MathProps;
            mspace: MathProps & { width?: string };
        }
    }
}

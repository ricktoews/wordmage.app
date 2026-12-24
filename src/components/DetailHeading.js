import { useMemo } from 'react';

export default function DetailHeading({ word }) {
	// Fit the measured Georgia text to 97% of the heading's container width.
	const fit = useMemo(() => {
		if (!window.CanvasRenderingContext2D) return '1em';
		const context = document.createElement('canvas').getContext('2d');
		if (!context) return '1em';
		context.font = '100px Georgia, serif';
		return 9700 / Math.max(1, context.measureText(word).width) + 'cqi';
	}, [word]);
	return <h2><span style={{ '--fit': fit }}>{word}</span></h2>;
}

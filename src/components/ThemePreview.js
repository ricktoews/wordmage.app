import { FontAwesomeIcon } from '@fortawesome/react-fontawesome';
import { faShareNodes, faShuffle } from '@fortawesome/free-solid-svg-icons';
import { Bookmark, FeaturedFavorite } from './ReaderSamples';

const favorite = { word: 'gloaming', def: 'The soft light of evening as day gives way to night.' };
const samples = [
	['serein', 'Fine rain falling from a clear sky at dusk.'],
	['lucent', 'Glowing with a soft, clear light.'],
	['susurrus', 'A low, continuous rustling or whispering sound.'],
];

export default function ThemePreview() {
	return (
		<section className="random-reader theme-preview" aria-label="Random page preview">
			<span className="preview-label">Preview</span>
			<div className="reader-heading">
				<div className="preview-title">Random words <small>({samples.length})</small></div>
				<div className="reader-tools" aria-hidden="true">
					<span className="preview-icon"><FontAwesomeIcon icon={faShareNodes} /></span>
					<span className="preview-icon reader-refresh"><FontAwesomeIcon icon={faShuffle} /></span>
				</div>
			</div>
			<FeaturedFavorite featuredWord={favorite} />
			<div className="reader-grid">
				<div className="word-list-scroller">
					{samples.map(([word, definition], index) => (
						<div className="word-item-container" key={word}>
							<div className="reader-entry">
								<span><strong>{word}.</strong> {definition}</span>
							</div>
							<span className={index === 1 ? 'reader-bookmark preview-saved' : 'reader-bookmark'}>
								<Bookmark saved={index === 1} />
							</span>
						</div>
					))}
				</div>
			</div>
		</section>
	);
}

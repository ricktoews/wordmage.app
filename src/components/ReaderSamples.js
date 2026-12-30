export function Bookmark({ saved }) {
	return (
		<svg width="20" height="20" viewBox="0 0 24 24" aria-hidden="true">
			<path d="M5 3h14v18l-7-5-7 5Z" stroke="currentColor" strokeLinejoin="round" strokeWidth="1.6" fill={saved ? 'currentColor' : 'none'} />
		</svg>
	);
}

export function FeaturedFavorite({ featuredWord }) {
	return (
		<aside className="reader-featured" aria-labelledby="featured-title">
			<h2 id="featured-title">
				<svg width="13" height="16" viewBox="0 0 14 17" aria-hidden="true">
					<path fill="currentColor" d="M1 1h12v15l-6-4-6 4Z" />
				</svg>
				Featured favorite
			</h2>
			<strong>{featuredWord.word}</strong>. {featuredWord.def || featuredWord.definition}
		</aside>
	);
}

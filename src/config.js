// src/config.js
export const TMDB_API_KEY = "76a327a724de6563297b5a4d68a6fcc4";
export const GEMINI_API_KEY = (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GEMINI_API_KEY) 
  ? import.meta.env.VITE_GEMINI_API_KEY 
  : (typeof import.meta !== 'undefined' && import.meta.env?.VITE_GCP_API_KEY) || '';
export const TMDB_BASE_URL = "https://api.themoviedb.org/3";
export const TMDB_IMAGE_BASE = "https://image.tmdb.org/t/p/w500";
export const TMDB_BACKDROP_BASE = "https://image.tmdb.org/t/p/w1280";

export const GENRE_PERSONAS = {
  'Crime': 'Gritty Crime Specialist',
  'Thriller': 'Suspense & Neo-Noir Devotee',
  'Mystery': 'Enigmatic Mystery Seeker',
  'Drama': 'Introspective Drama Purist',
  'Science Fiction': 'Futuristic Sci-Fi Visionary',
  'Sci-Fi': 'Futuristic Sci-Fi Visionary',
  'Action': 'High-Octane Adrenaline Junkie',
  'Comedy': 'Feel-Good Comedy Enthusiast',
  'Horror': 'Midnight Horror Aficionado',
  'Romance': 'Hopeless Romantic Cinephile',
  'Animation': 'Whimsical Animation Explorer',
  'Adventure': 'Epic Quest Adventurer',
  'Fantasy': 'Mythic World Dreamer',
  'Documentary': 'Realist Truth Seeker'
};

export const DAY_ORDER = ['Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday', 'Sunday'];

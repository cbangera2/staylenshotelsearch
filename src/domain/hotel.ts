export type Money = {
  amount: number
  currency: string
}

export type TripadvisorSnapshot = {
  rating: number
  reviewCount: number
  fetchedAt?: string
}

export type HotelOffer = {
  id: string
  name: string
  totalPrice?: Money
  nightlyPrice?: Money
  latitude?: number
  longitude?: number
  tripadvisor?: TripadvisorSnapshot
  itineraryMinutes?: number
  sourceUrl?: string
}

export type RankingWeights = {
  quality: number
  popularity: number
  price: number
  location: number
}

export type RankedHotel = HotelOffer & {
  rank: number
  score: number
  components: {
    quality: number
    popularity: number
    price: number
    location: number
  }
  reasons: string[]
}


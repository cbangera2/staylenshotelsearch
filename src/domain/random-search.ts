export type RandomStaySearch = {
  checkIn: string
  checkOut: string
  adults: number
  rooms: number
}

function randomInteger(
  minimum: number,
  maximum: number,
  random: () => number,
) {
  const value = Math.min(0.999999, Math.max(0, random()))
  return minimum + Math.floor(value * (maximum - minimum + 1))
}

function addDays(date: Date, days: number) {
  const result = new Date(date.getFullYear(), date.getMonth(), date.getDate())
  result.setDate(result.getDate() + days)
  return result
}

function formatDate(date: Date) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function createRandomStaySearch(
  today = new Date(),
  random: () => number = Math.random,
): RandomStaySearch {
  const checkIn = addDays(today, randomInteger(14, 180, random))
  const nights = randomInteger(1, 5, random)
  const adults = randomInteger(1, 4, random)
  const rooms = randomInteger(1, Math.min(2, adults), random)

  return {
    checkIn: formatDate(checkIn),
    checkOut: formatDate(addDays(checkIn, nights)),
    adults,
    rooms,
  }
}

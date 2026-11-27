export function buildDemoListings(ownerId: string, agentId: string | null, now = new Date()) {
  const cities = [
    { city: "Dehradun", state: "Uttarakhand", neighborhoods: ["Rajpur Road", "Clement Town", "Vasant Vihar"] },
    { city: "Jaipur", state: "Rajasthan", neighborhoods: ["Civil Lines", "Vaishali Nagar", "Malviya Nagar"] },
    { city: "Pune", state: "Maharashtra", neighborhoods: ["Baner", "Koregaon Park", "Kothrud"] },
    { city: "Bengaluru", state: "Karnataka", neighborhoods: ["Indiranagar", "Jayanagar", "Whitefield"] },
    { city: "Kochi", state: "Kerala", neighborhoods: ["Fort Kochi", "Panampilly Nagar", "Kakkanad"] },
    { city: "Chandigarh", state: "Chandigarh", neighborhoods: ["Sector 8", "Sector 17", "Sector 35"] },
  ] as const;
  const types = ["Apartment", "Independent house", "Villa", "Studio"] as const;
  const imagePaths = ["/images/architecture-01.svg", "/images/architecture-02.svg", "/images/architecture-03.svg", "/images/architecture-04.svg", "/images/architecture-05.svg", "/images/architecture-06.svg"] as const;
  const amenityChoices = ["Balcony", "Lift", "Garden", "Parking", "Security", "Workspace", "Pool", "Pet-friendly", "Solar hot water"] as const;

  return Array.from({ length: 72 }, (_, index) => {
    const city = cities[index % cities.length];
    const neighborhood = city.neighborhoods[(index + Math.floor(index / 6)) % city.neighborhoods.length];
    const purpose = index % 3 === 0 ? "SALE" : "RENT";
    const propertyType = types[index % types.length];
    const bedrooms = index % 5;
    const price = purpose === "RENT" ? 18_000 + ((index * 6_850) % 92_000) : 4_200_000 + ((index * 475_000) % 11_000_000);
    const status = index < 60 ? "PUBLISHED" : index < 67 ? "PENDING_REVIEW" : "DRAFT";
    const assignedAgentId = agentId && index % 4 === 0 ? agentId : null;
    const daysAgo = (index * 7) % 38;
    return {
      id: `demo-property-${String(index + 1).padStart(3, "0")}`,
      slug: `demo-${city.city.toLowerCase()}-${purpose.toLowerCase()}-${index + 1}`,
      createdBy: assignedAgentId ?? ownerId,
      assignedAgentId,
      title: `${propertyType} with ${bedrooms || 1} bedrooms in ${neighborhood}`,
      description: `Illustrative ${bedrooms || 1}-bedroom ${propertyType.toLowerCase()} in a sample ${neighborhood} setting. This record and its pricing are synthetic demonstration content for testing property search, comparison and workflow states. Contact the listed account to confirm current availability and every additional cost.`,
      purpose,
      propertyType,
      status,
      city: city.city,
      neighborhood,
      address: `${14 + (index % 60)}, Sample Avenue, ${neighborhood}, ${city.city}, ${city.state}`,
      price: String(price),
      currency: "INR",
      bedrooms,
      bathrooms: Math.max(1, Math.ceil(bedrooms * 0.8)),
      area: String(640 + ((index * 97) % 2_300)),
      areaUnit: "sq ft",
      amenities: amenityChoices.filter((_, amenityIndex) => (index + amenityIndex) % (amenityIndex + 2) === 0).slice(0, 5),
      coverImage: imagePaths[index % imagePaths.length],
      imageAlt: `Original architectural illustration for the ${city.city} demo listing`,
      lastAvailabilityConfirmedAt: purpose === "RENT" ? new Date(now.getTime() - daysAgo * 86_400_000) : null,
      publishedAt: status === "PUBLISHED" ? new Date(now.getTime() - (index % 200) * 86_400_000) : null,
      isDemo: true,
    };
  });
}

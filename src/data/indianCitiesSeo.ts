export interface IndianCitySeoInfo {
  slug: string;
  city: string;
  state: string;
  popularAreas: string[];
  description: string;
}

export const ALL_INDIA_SEO_CITIES: IndianCitySeoInfo[] = [
  {
    slug: 'delhi',
    city: 'Delhi',
    state: 'Delhi NCR',
    popularAreas: ['Mukherjee Nagar', 'North Campus', 'Laxmi Nagar', 'Karol Bagh', 'Hauz Khas'],
    description:
      'Verified student, boys, and girls hostels across Delhi NCR near DU campuses and coaching hubs.',
  },
  {
    slug: 'bengaluru',
    city: 'Bengaluru',
    state: 'Karnataka',
    popularAreas: ['Koramangala', 'HSR Layout', 'BTM Layout', 'Electronic City', 'Yelahanka'],
    description:
      'Modern student and working-professional hostels in Bengaluru managed on Hosteliq.',
  },
  {
    slug: 'kota',
    city: 'Kota',
    state: 'Rajasthan',
    popularAreas: ['Vigyan Nagar', 'Rajeev Gandhi Nagar', 'Landmark City', 'Mahaveer Nagar'],
    description:
      'Safe JEE & NEET student hostels in Kota with mess, security, and digital parent updates.',
  },
  {
    slug: 'pune',
    city: 'Pune',
    state: 'Maharashtra',
    popularAreas: ['Viman Nagar', 'Kothrud', 'Hinjewadi', 'Wakad', 'Shivajinagar'],
    description:
      'Verified student hostels and co-living accommodations across Pune college zones.',
  },
  {
    slug: 'mumbai',
    city: 'Mumbai',
    state: 'Maharashtra',
    popularAreas: ['Andheri', 'Vile Parle', 'Powai', 'Dadar', 'Thane'],
    description:
      'Explore secure boys and girls hostels across Mumbai near universities and transit hubs.',
  },
  {
    slug: 'hyderabad',
    city: 'Hyderabad',
    state: 'Telangana',
    popularAreas: ['Ameerpet', 'Madhapur', 'Gachibowli', 'Kukatpally', 'Dilsukhnagar'],
    description:
      'Student and IT resident hostels across Hyderabad with transparent billing and operations.',
  },
  {
    slug: 'jaipur',
    city: 'Jaipur',
    state: 'Rajasthan',
    popularAreas: ['Malviya Nagar', 'Mansarovar', 'Vaishali Nagar', 'Gopalpura'],
    description:
      'Clean and secure student hostels in Jaipur near coaching institutes and universities.',
  },
  {
    slug: 'chennai',
    city: 'Chennai',
    state: 'Tamil Nadu',
    popularAreas: ['Adyar', 'Anna Nagar', 'Velachery', 'Tambaram', 'OMR'],
    description:
      'Verified student accommodations and hostels across Chennai managed with digital receipts.',
  },
  {
    slug: 'ahmedabad',
    city: 'Ahmedabad',
    state: 'Gujarat',
    popularAreas: ['Navrangpura', 'Satellite', 'Bopal', 'Vastrapur'],
    description:
      'Trusted hostels near universities and coaching centers in Ahmedabad & Gandhinagar.',
  },
  {
    slug: 'chandigarh',
    city: 'Chandigarh',
    state: 'Chandigarh / Punjab',
    popularAreas: ['Sector 15', 'Sector 34', 'Mohali', 'Kharar'],
    description:
      'Verified hostels across Chandigarh, Mohali, and Panchkula for students and aspirants.',
  },
  {
    slug: 'indore',
    city: 'Indore',
    state: 'Madhya Pradesh',
    popularAreas: ['Bhawarkua', 'Vijay Nagar', 'Palasia', 'Geeta Bhawan'],
    description:
      'Popular student hostels in Indore near university and competitive exam coaching hubs.',
  },
  {
    slug: 'lucknow',
    city: 'Lucknow',
    state: 'Uttar Pradesh',
    popularAreas: ['Aliganj', 'Hazratganj', 'Gomti Nagar', 'Kapoorthala'],
    description:
      'Safe boys and girls hostels across Lucknow with organized attendance, mess, and fees.',
  },
  {
    slug: 'kolkata',
    city: 'Kolkata',
    state: 'West Bengal',
    popularAreas: ['Salt Lake', 'Jadavpur', 'College Street', 'New Town'],
    description:
      'Verified hostels in Kolkata serving college students and working residents.',
  },
  {
    slug: 'patna',
    city: 'Patna',
    state: 'Bihar',
    popularAreas: ['Boring Road', 'Kankarbagh', 'Ashok Rajpath', 'Bazar Samiti'],
    description:
      'Verified student and coaching hostels across Patna with parent-friendly transparency.',
  },
  {
    slug: 'bhubaneswar',
    city: 'Bhubaneswar',
    state: 'Odisha',
    popularAreas: ['Patia', 'Saheed Nagar', 'Khandagiri', 'Jayadev Vihar'],
    description:
      'Modern hostels in Bhubaneswar close to major engineering and medical institutions.',
  },
];

export function findSeoCityBySlug(citySlug?: string): IndianCitySeoInfo | undefined {
  if (!citySlug) return undefined;
  const clean = citySlug.toLowerCase().trim();
  return ALL_INDIA_SEO_CITIES.find((c) => c.slug === clean);
}

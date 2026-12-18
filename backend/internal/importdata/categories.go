package importdata

// Exact user-defined names take precedence over these conservative aliases.
func CategoryAlias(name string) string {
	switch norm(name) {
	case "супермаркеты", "продукты", "рестораны", "кафе", "фастфуд", "кафе и рестораны", "еда", "продукты питания":
		return "Food"
	case "такси", "транспорт", "общественный транспорт", "азс", "топливо":
		return "Transport"
	case "здоровье", "медицина", "аптеки":
		return "Health"
	case "досуг", "развлечения", "кино":
		return "Entertainment"
	case "одежда и обувь", "покупки", "шопинг":
		return "Shopping"
	case "зарплата", "заработная плата":
		return "Salary"
	case "фриланс":
		return "Freelance"
	case "подарок", "подарки":
		return "Gift"
	case "прочее", "другое":
		return "Other"
	}
	return ""
}


def calculate_upc_checksum(upc11):
    # Assumes input is a string of 11 digits
    odd_sum = sum(int(upc11[i]) for i in range(0, 11, 2))
    even_sum = sum(int(upc11[i]) for i in range(1, 10, 2))
    total = (odd_sum * 3) + even_sum
    check_digit = (10 - (total % 10)) % 10
    return str(check_digit)

def correct_upc(upc_raw):
    upc = ''.join(filter(str.isdigit, upc_raw))  # Clean non-digit chars
    length = len(upc)

    if length == 10:
        base = '0' + upc
        return base + calculate_upc_checksum(base)
    elif length == 11:
        return '0' + upc
    elif length == 12:
        return upc
    elif length == 13:
        return upc 
    else:
        return upc
    
def get_corrected_data(data: dict):
    for recall in data:
        for product in recall.get('products', []):
            if 'UPC' in product and product['UPC'] is not None:
                product['UPC'] = correct_upc(product['UPC'])
    return data